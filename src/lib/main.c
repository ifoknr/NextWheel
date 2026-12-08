/* TODO: See if force umount denylist was set, if so, mark as conflicting modules */
// Do above by seeing some mount info ig (seeing if tsome mount or smth exists)

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stddef.h>
#include <errno.h>
#include <dlfcn.h>
#include <time.h>
#include <fcntl.h>
#include <dirent.h>
#include <stdbool.h>
#include <stdint.h>
#include <sys/mount.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <sys/mman.h>
#include <sys/socket.h>

#include <sched.h>
#include <signal.h>
#include <unistd.h>
#include <pthread.h>

#include <jni.h>

#include "utils.h"
#include "hiding.h"

#include "zygisk.h"

struct api_table *api_table;
JNIEnv *tw_env;

/* INFO: Global variables, the same for all processes */
void *rz_base = NULL;
dev_t rz_dev = 0;
ino_t rz_ino = 0;

struct tw_mem_info tw_info;

/* INFO: Process specific variables */
uint32_t flags = 0;

int cfd = -1;
struct module_state g_state = { 0 };

int my_munmap(void *addr, size_t length) {
  LOGD("munmap called with addr=%p, length=%zu", addr, length);
  if (addr == rz_base) {
    LOGD("munmap: dladdr failed, found ReZygisk's library");

    /* INFO: Hiding code START - must run BEFORE unmapping libzygisk.so */
    if (g_state.is_ignoring) {
      LOGD("Module is set to be ignoring, nothing to do in deconstruction.");

      goto finish_hiding_post;
    }

    if (!(((flags & PROCESS_ON_DENYLIST) == PROCESS_ON_DENYLIST && g_state.disable_denylist_logic_inversion) || 
        ((flags & PROCESS_ON_DENYLIST) != PROCESS_ON_DENYLIST && !g_state.disable_denylist_logic_inversion))) {
      LOGD("Process not on denylist, nothing to do in deconstruction.");

      goto finish_hiding_post;
    }

    /* INFO: Utilizes dl_iterate_phdr, by CSOLoader, which resides in libzygisk.so */
    if (!g_state.disable_module_loading_traces_hiding) do_atexit_hiding(api_table, tw_env);

    finish_hiding_post:
      do_deinitialize();

      /* INFO: Part of module status system */
      enum daemon_operations op = DAEMON_CHECK_POINT;
      write_loop(cfd, &op, sizeof(op));

      enum module_status status = MODULE_STATUS_HIDING;
      write_loop(cfd, &status, sizeof(status));

      uint32_t pid = getpid();
      write_loop(cfd, &pid, sizeof(pid));

      op = DAEMON_GOODBYE;
      write_loop(cfd, &op, sizeof(op));

      close(cfd);
      /* INFO: Part of module status system */
    /* INFO: Hiding code END */

    /* INFO: Now safe to unmap libzygisk.so */
    munmap(addr, length);

    [[clang::musttail]] return munmap((void *)tw_info.start, tw_info.size);
  }

  return munmap(addr, length);
}

void preSpecialize(const char *process_name) {
  int tmp_fd = api_table->connectCompanion(api_table->impl);
  if (tmp_fd == -1)
    goto cleanup;

  /* INFO: To not create fd gaps, we move the companion fd to a reserved high fd. 300 is random.  */
  #define TW_CFD_RESERVED 300
  if (dup2(tmp_fd, TW_CFD_RESERVED) == -1) {
    PLOGE("dup2 companion fd to reserved high fd");

    cfd = tmp_fd;
  } else {
    close(tmp_fd);
    cfd = TW_CFD_RESERVED;
  }

  api_table->exemptFd(cfd);

  enum daemon_operations op = DAEMON_CHECK_IGNORING;
  write_loop(cfd, &op, sizeof(op));

  LOGI("Checking if module is set to be ignoring.");

  if (read_loop(cfd, &g_state, sizeof(g_state)) == -1) {
    LOGI("Failed to read state, requested to dlclose NextWheel.");

    g_state.is_ignoring = true;

    goto cleanup;
  }

  /* INFO: Ignore everyone and everything will make NextWheel completely disappear and behave like
              it never existed.
  */
  if (g_state.is_ignoring) {
    LOGI("Module is set to be ignoring, requested to dlclose NextWheel.");

    goto cleanup;
  }

  /* INFO: Part of module status system */
  op = DAEMON_CHECK_POINT;
  write_loop(cfd, &op, sizeof(op));

  enum module_status status = MODULE_STATUS_INJECTED;
  write_loop(cfd, &status, sizeof(status));

  uint32_t pid = getpid();
  write_loop(cfd, &pid, sizeof(pid));
  /* INFO: Part of module status system */

  flags = api_table->getFlags(api_table->impl);
  if (((flags & PROCESS_ON_DENYLIST) == PROCESS_ON_DENYLIST && g_state.disable_denylist_logic_inversion) || 
      ((flags & PROCESS_ON_DENYLIST) != PROCESS_ON_DENYLIST && !g_state.disable_denylist_logic_inversion)) {
    LOGI("Process is on denylist, cleaning extended traces.");

    if (!g_state.disable_gsi_hiding && !do_gsi_hiding(api_table, tw_env)) goto cleanup;
    if (!g_state.disable_zygote_mountinfo_leak_fixing && !do_zygote_mountinfo_leak_hiding(api_table, tw_env)) goto cleanup;
    if (!g_state.disable_maps_hiding && !do_maps_hiding(api_table, tw_env)) goto cleanup;
    if (!g_state.disable_custom_font_loading && !do_custom_font_loading(api_table, tw_env)) goto cleanup;
    if (!g_state.disable_frida_traces_hiding && !do_frida_hiding(api_table, tw_env)) goto cleanup;
  }

  if (!g_state.disable_denylist_logic_inversion) {
    if (!do_denylist_logic_inversion(api_table, tw_env, flags)) goto cleanup;
  }

  if (((flags & PROCESS_ON_DENYLIST) == PROCESS_ON_DENYLIST && g_state.disable_denylist_logic_inversion) || 
      ((flags & PROCESS_ON_DENYLIST) != PROCESS_ON_DENYLIST && !g_state.disable_denylist_logic_inversion)) {
    if (!g_state.disable_revanced_mounts_umount && !do_revanced_mounts_umount(api_table, tw_env, process_name)) goto cleanup;
  }

  cleanup:
    do_deinitialize();
}

void preAppSpecialize(void *mod_data, struct AppSpecializeArgs *args) {
  (void) mod_data; (void) args;

  if (rz_dev == 0 || rz_ino == 0 || tw_info.start == 0 || tw_info.size == 0) {
    do_deinitialize();

    api_table->setOption(api_table->impl, DLCLOSE_MODULE_LIBRARY);

    return;
  }

  /* INFO: Deferencing nice_name is necessary. In C++, & does that job */
  const char *process = (*tw_env)->GetStringUTFChars(tw_env, *args->nice_name, NULL);
  preSpecialize(process);
  (*tw_env)->ReleaseStringUTFChars(tw_env, *args->nice_name, process);

  LOGD("Now setting custom unmap hook to hide NextWheel's library");
  api_table->pltHookRegister(rz_dev, rz_ino, "munmap", (void *)my_munmap, NULL);
  if (!api_table->pltHookCommit()) {
    LOGE("Failed to commit plt hook for munmap, requested to dlclose NextWheel.");

    do_deinitialize();

    /* INFO: my_munmap will never run, so end the module status system here as it would:
               HIDING removes this process' entry, which INJECTED already added, so it is
               not taken as a crash. */
    if (cfd != -1) {
      enum daemon_operations op = DAEMON_CHECK_POINT;
      write_loop(cfd, &op, sizeof(op));

      enum module_status status = MODULE_STATUS_HIDING;
      write_loop(cfd, &status, sizeof(status));

      uint32_t pid = getpid();
      write_loop(cfd, &pid, sizeof(pid));

      op = DAEMON_GOODBYE;
      write_loop(cfd, &op, sizeof(op));

      close(cfd);
      cfd = -1;
    }

    api_table->setOption(api_table->impl, DLCLOSE_MODULE_LIBRARY);

    return;
  }

  enum daemon_operations op = DAEMON_CHECK_POINT;
  write_loop(cfd, &op, sizeof(op));

  enum module_status status = MODULE_STATUS_MIDPERFORMING;
  write_loop(cfd, &status, sizeof(status));

  uint32_t pid = getpid();
  write_loop(cfd, &pid, sizeof(pid));
}

void preServerSpecialize(void *mod_data, struct ServerSpecializeArgs *args) {
  (void) mod_data; (void) args;

  if (rz_dev == 0 || rz_ino == 0 || tw_info.start == 0 || tw_info.size == 0) {
    do_deinitialize();

    api_table->setOption(api_table->impl, DLCLOSE_MODULE_LIBRARY);

    return;
  }

  cfd = api_table->connectCompanion(api_table->impl);
  if (cfd == -1) return;

  enum daemon_operations op = DAEMON_CHECK_IGNORING;
  write_loop(cfd, &op, sizeof(op));

  if (read_loop(cfd, &g_state, sizeof(g_state)) == -1) {
    LOGI("Failed to read state in system server.");

    close(cfd);

    return;
  }

  close(cfd);

  LOGD("Successfully initialized NextWheel daemon.");
}

void postAppSpecialize(void *mod_data, const struct AppSpecializeArgs *args) {
  (void) mod_data; (void) args;
}

void postServerSpecialize(void *mod_data, const struct ServerSpecializeArgs *args) {
  (void) mod_data; (void) args;

  api_table->setOption(api_table->impl, DLCLOSE_MODULE_LIBRARY);
}

__attribute__((constructor)) static void tw_initialization(void) {
  if (!str_starts_with(getprogname(), "zygote")) {
    LOGI("Process is not zygote, it's ReZygiskd.");

    return;
  }

  /* INFO: Global initialization */
  /* INFO: Without the maps, ReZygisk's library can't be found. Leaving rz_dev at 0 makes
             pre*Specialize dlclose NextWheel. */
  struct maps *maps = do_preinitialize() ? get_global_maps() : NULL;
  if (!maps) {
    LOGE("Failed to parse maps, requested to dlclose NextWheel.");

    g_state.is_ignoring = true;

    do_deinitialize();

    return;
  }

  for (size_t i = 0; i < maps->size; i++) {
    struct map *map = &maps->maps[i];
    if (!map->path || !strstr(map->path, "rezygisk")) continue;

    if (!rz_base) rz_base = (void *)map->addr_start;
    rz_dev = map->dev;
    rz_ino = map->inode;

    LOGD("Found ReZygisk map at %s, dev=%d, ino=%d", map->path, (int)rz_dev, (int)rz_ino);
  }

  if (rz_dev == 0 || rz_ino == 0) {
    LOGE("Failed to find ReZygisk's library in maps, requested to dlclose NextWheel.");

    g_state.is_ignoring = true;

    do_deinitialize();

    return;
  }

  tw_info = tw_get_mem_info();
  if (tw_info.start == 0 || tw_info.size == 0) {
    LOGE("Failed to get NextWheel's memory region, requested to dlclose NextWheel.");

    g_state.is_ignoring = true;

    do_deinitialize();

    return;
  }

  LOGD("NextWheel memory region: start=%p, size=%zu", (void *)tw_info.start, tw_info.size);
}

void zygisk_module_entry(struct api_table *table, JNIEnv *env) {
  api_table = table;
  tw_env = env;

  static struct module_abi abi = {
    .api_version = 5,
    .impl = "TW FTW",
    .preAppSpecialize = preAppSpecialize,
    .postAppSpecialize = postAppSpecialize,
    .preServerSpecialize = preServerSpecialize,
    .postServerSpecialize = postServerSpecialize
  };

  if (!table->registerModule(table, &abi)) return;
}

static bool has_crashed = false;

/* INFO: Processes that died after starting NextWheel's hiding but before finishing it.
           One death can be Android killing an app while it starts; NextWheel breaking
           apps kills many, so only a few of them in one boot count as a crash. */
#define TW_DEATHS_FOR_CRASH 3
static size_t died_mid_hiding = 0;

/* INFO: mnt string caching system. Every app gets its own companion thread, so the
           string is only published, under the lock, once it was fully received. */
static char mnt_string[1024] = { 0 };
static char *mnt_line = NULL;
static pthread_mutex_t mnt_string_lock = PTHREAD_MUTEX_INITIALIZER;

/* INFO: RVU system */
static char **rvx_mounts = NULL;
static size_t rvx_mounts_size = 0;
static bool has_rvx_checked = false;

static size_t tw_rvx_modules_size = 0;

/* INFO: Checkpointing system */
struct tw_process_state {
  bool performed_hiding;
  uint32_t pid;
  time_t opened_at;
};

static struct tw_process_state *process_states = NULL;
static size_t process_states_size = 0;
static pthread_mutex_t process_states_lock = PTHREAD_MUTEX_INITIALIZER;

/* INFO: state file caching system. The state file is read on every app spawn
           (DAEMON_CHECK_IGNORING); it almost never changes, so cache the parsed
           result and only re-read when the file's inode, size or mtime changes. */
static struct module_state cached_state = { 0 };
static bool has_cached_state = false;
static struct stat cached_state_st;
static pthread_mutex_t state_lock = PTHREAD_MUTEX_INITIALIZER;

static bool same_state_file(const struct stat *a, const struct stat *b) {
  return a->st_dev == b->st_dev && a->st_ino == b->st_ino && a->st_size == b->st_size &&
         a->st_mtim.tv_sec == b->st_mtim.tv_sec && a->st_mtim.tv_nsec == b->st_mtim.tv_nsec;
}

/* INFO: The kernel updates mtime with a coarse clock, so two writes close together
           can share one mtime. Only cache a file whose mtime is more than a second
           old, so a write that lands in the same tick is never missed. */
static bool state_file_settled(const struct stat *st) {
  struct timespec now;
  if (clock_gettime(CLOCK_REALTIME, &now) == -1) return false;

  return now.tv_sec - st->st_mtim.tv_sec >= 2;
}

static int parse_state_file(struct module_state *state) {
  FILE *fp = fopen("/data/adb/treat_wheel/state", "r");
  if (!fp) {
    PLOGE("Open state file");

    return -1;
  }

  memset(state, 0, sizeof(*state));

  static const struct { const char *key; size_t off; } fields[] = {
    { "ignoring",                             offsetof(struct module_state, is_ignoring) },
    { "disable_prop_spoofing",                offsetof(struct module_state, disable_prop_spoofing) },
    { "disable_gsi_hiding",                   offsetof(struct module_state, disable_gsi_hiding) },
    { "disable_zygote_mountinfo_leak_fixing", offsetof(struct module_state, disable_zygote_mountinfo_leak_fixing) },
    { "disable_maps_hiding",                  offsetof(struct module_state, disable_maps_hiding) },
    { "disable_revanced_mounts_umount",       offsetof(struct module_state, disable_revanced_mounts_umount) },
    { "disable_custom_font_loading",          offsetof(struct module_state, disable_custom_font_loading) },
    { "disable_denylist_logic_inversion",     offsetof(struct module_state, disable_denylist_logic_inversion) },
    { "disable_module_loading_traces_hiding", offsetof(struct module_state, disable_module_loading_traces_hiding) },
    { "disable_frida_traces_hiding",          offsetof(struct module_state, disable_frida_traces_hiding) }
  };

  char line[128];
  while (fgets(line, sizeof(line), fp)) {
    for (size_t i = 0; i < sizeof(fields) / sizeof(fields[0]); i++) {
      size_t key_len = strlen(fields[i].key);
      if (strncmp(line, fields[i].key, key_len) != 0 || line[key_len] != '=') continue;

      bool value = strncmp(line + key_len + 1, "true", strlen("true")) == 0;
      *(bool *)((char *)state + fields[i].off) = value;

      LOGI("Found %s state: %d", fields[i].key, value);

      break;
    }
  }

  fclose(fp);

  return 0;
}

/* INFO: Custom font caching system. Module fonts only change on reboot, so scan
           /data/adb/modules once, keep the fds open (O_CLOEXEC), and re-send them
           on every spawn instead of re-walking every module and re-opening every
           font file. */
static int *cached_font_fds = NULL;
static size_t cached_fonts_length = 0;
static bool fonts_scanned = false;
static pthread_mutex_t fonts_lock = PTHREAD_MUTEX_INITIALIZER;

/* INFO: Returns 0 on success (*out_len may be 0), -1 on hard failure. */
static int scan_fonts(int **out_fds, size_t *out_len) {
  DIR *dir = opendir("/data/adb/modules");
  if (!dir) {
    PLOGE("Open /data/adb/modules");

    return -1;
  }

  int *fonts_fds = NULL;
  size_t fonts_length = 0;

  struct dirent *entry;
  while ((entry = readdir(dir)) != NULL) {
    if (entry->d_type != DT_DIR || str_equal(entry->d_name, ".") || str_equal(entry->d_name, "..")) continue;

    char path[PATH_MAX];
    snprintf(path, sizeof(path), "/data/adb/modules/%s/disable", entry->d_name);

    if (access(path, F_OK) == 0) {
      LOGI("Module %s is disabled, skipping.", entry->d_name);

      continue;
    }

    static const char *font_subdirs[] = { "system/fonts", "product/fonts" };
    for (size_t i = 0; i < sizeof(font_subdirs) / sizeof(font_subdirs[0]); i++) {
      snprintf(path, sizeof(path), "/data/adb/modules/%s/%s", entry->d_name, font_subdirs[i]);

      DIR *fonts_dir = opendir(path);
      if (!fonts_dir) continue;

      struct dirent *font_entry;
      while ((font_entry = readdir(fonts_dir)) != NULL) {
        if (font_entry->d_type != DT_REG) continue;

        char font_file[PATH_MAX];
        snprintf(font_file, sizeof(font_file), "%s/%s", path, font_entry->d_name);

        LOGD("Found font file: %s", font_file);

        int fd = open(font_file, O_RDONLY | O_CLOEXEC);
        if (fd == -1) {
          PLOGE("Open font file");

          continue;
        }

        int *tmp_fonts_fds = realloc(fonts_fds, sizeof(int) * (fonts_length + 1));
        if (!tmp_fonts_fds) {
          PLOGE("Failed to allocate memory for fonts_fds");

          close(fd);
          closedir(fonts_dir);
          closedir(dir);

          for (size_t j = 0; j < fonts_length; j++) close(fonts_fds[j]);
          free(fonts_fds);

          return -1;
        }
        fonts_fds = tmp_fonts_fds;

        fonts_fds[fonts_length++] = fd;
      }

      closedir(fonts_dir);
    }
  }

  closedir(dir);

  *out_fds = fonts_fds;
  *out_len = fonts_length;

  return 0;
}

void zygisk_companion_entry(int module_fd) {
  while (1) {
    enum daemon_operations op;
    ssize_t ret = read(module_fd, &op, sizeof(op));
    if (ret == 0)
      goto cleanup;

    if (ret < 0) {
      PLOGE("Read operation");

      goto cleanup;
    }

    if (op == DAEMON_CHECK_IGNORING) {
      struct module_state state;
      struct stat st;
      bool have_stat = stat("/data/adb/treat_wheel/state", &st) == 0;
      bool got_cached = false;

      /* INFO: Serve from cache when the file is unchanged since last parse. */
      if (have_stat) {
        pthread_mutex_lock(&state_lock);
        if (has_cached_state && same_state_file(&cached_state_st, &st)) {
          state = cached_state;
          got_cached = true;
        }
        pthread_mutex_unlock(&state_lock);
      }

      if (!got_cached) {
        if (parse_state_file(&state) == -1) {
          goto cleanup;
        }

        if (have_stat && state_file_settled(&st)) {
          pthread_mutex_lock(&state_lock);
          cached_state = state;
          cached_state_st = st;
          has_cached_state = true;
          pthread_mutex_unlock(&state_lock);
        }
      }

      write_loop(module_fd, &state, sizeof(state));
    } else if (op == DAEMON_CHECK_FONTS) {
      /* INFO: Scan once and cache the open fds; re-send them on later spawns. */
      pthread_mutex_lock(&fonts_lock);
      if (!fonts_scanned) {
        int *fds = NULL;
        size_t len = 0;

        if (scan_fonts(&fds, &len) == -1) {
          pthread_mutex_unlock(&fonts_lock);

          uint8_t ret_state = 0;
          write_loop(module_fd, &ret_state, sizeof(ret_state));

          goto cleanup;
        }

        cached_font_fds = fds;
        cached_fonts_length = len;
        fonts_scanned = true;

        LOGI("Scanned and cached %zu fonts.", len);
      }

      /* INFO: Immutable after the first scan, so safe to use outside the lock. */
      int *fonts_fds = cached_font_fds;
      size_t fonts_length = cached_fonts_length;
      pthread_mutex_unlock(&fonts_lock);

      uint8_t ret_state = fonts_length != 0 ? 1 : 0;
      write_loop(module_fd, &ret_state, sizeof(ret_state));

      if (fonts_length == 0) {
        LOGI("No fonts found, nothing to do.");

        continue;
      }

      LOGI("Found %zu fonts to be loaded.", fonts_length);

      if (write_loop(module_fd, &fonts_length, sizeof(fonts_length)) == -1) {
        PLOGE("Write fonts length");

        /* INFO: Cached fds are kept open for reuse; do not close them here. */
        goto cleanup;
      }

      for (size_t i = 0; i < fonts_length; i++) {
        if (write_fd(module_fd, fonts_fds[i]) == -1) {
          PLOGE("Write font fd");
        }

        /* INFO: Do NOT close; fds are cached and re-sent on later spawns. */
      }

      LOGI("Finished sending fonts to be loaded.");
    } else if (op == DAEMON_CHECK_POINT) {
      enum module_status status;
      if (read_loop(module_fd, &status, sizeof(status)) == -1) {
        PLOGE("Read status");

        goto cleanup;
      }

      uint32_t ppid;
      if (read_loop(module_fd, &ppid, sizeof(ppid)) == -1) {
        PLOGE("Read ppid");

        goto cleanup;
      }

      if (has_crashed) {
        LOGW("NextWheel has crashed, refusing to set new state.");

        continue;
      }

      /* INFO: Look for processes that started hiding more than 30s ago without finishing.
                 One still alive is stuck in NextWheel's code: a crash. One that is gone
                 died while hiding, which a single kill by Android also explains, so it is
                 dropped and only counted. */
      pthread_mutex_lock(&process_states_lock);
      time_t time_now = mono_sec_now();
      for (size_t i = 0; i < process_states_size;) {
        if (time_now - process_states[i].opened_at <= 30 || process_states[i].performed_hiding) {
          i++;

          continue;
        }

        if (kill((pid_t)process_states[i].pid, 0) == -1 && errno == ESRCH) {
          died_mid_hiding++;

          LOGW("Process %d died while hiding (%zu so far this boot).", process_states[i].pid, died_mid_hiding);

          process_states[i] = process_states[process_states_size - 1];
          process_states_size--;

          if (died_mid_hiding >= TW_DEATHS_FOR_CRASH) {
            LOGE("%zu processes died while hiding, assuming NextWheel has crashed.", died_mid_hiding);

            has_crashed = true;
          }

          continue;
        }

        LOGE("Process %d has been stuck in hiding for more than 30 seconds (%d seconds), assuming it has crashed.", process_states[i].pid, (int)(time_now - process_states[i].opened_at));

        has_crashed = true;

        break;
      }

      if (has_crashed) {
        free(process_states);
        process_states = NULL;
        process_states_size = 0;
      } else if (process_states_size == 0 && process_states) {
        free(process_states);
        process_states = NULL;
      }

      pthread_mutex_unlock(&process_states_lock);

      if (has_crashed) {
        LOGE("NextWheel has crashed, setting proper state.");

        pthread_mutex_lock(&process_states_lock);

        if (process_states_size != 0) {
          LOGD("Clearing all existing process states.");

          free(process_states);
          process_states = NULL;
          process_states_size = 0;
        }

        pthread_mutex_unlock(&process_states_lock);

        int ffd = open("/data/adb/treat_wheel/status", O_WRONLY | O_CREAT, 0644);
        if (ffd == -1) {
          PLOGE("Open status file");

          goto cleanup;
        }

        write(ffd, "crashed\n", strlen("crashed\n"));

        close(ffd);

        continue;
      }

      if (status == MODULE_STATUS_HIDING) {
        pthread_mutex_lock(&process_states_lock);

        /* INFO: Process execution went well. Remove it. */
        struct tw_process_state *found = NULL;
        size_t i = 0;

        for (; i < process_states_size; i++) {
          if (process_states[i].pid != ppid) continue;

          LOGD("Found process now finalized in NextWheel execution with pid %d, removing. Now, %zu process being tracked.", ppid, process_states_size - 1);

          found = &process_states[i];

          break;
        }

        if (found) {
          memset(found, 0, sizeof(*found));

          for (size_t j = i; j < process_states_size - 1; j++) {
            process_states[j] = process_states[j + 1];
          }

          process_states_size--;
          if (process_states_size == 0) {
            if (process_states) {
              free(process_states);
              process_states = NULL;
            }
          } else {
            struct tw_process_state *tmp_states = realloc(process_states, sizeof(struct tw_process_state) * process_states_size);
            if (tmp_states) process_states = tmp_states;
          }
        }

        bool reset_status = process_states_size == 0;
        pthread_mutex_unlock(&process_states_lock);

        if (reset_status) {
          LOGD("No existing process states, resetting status to hiding.");

          int ffd = open("/data/adb/treat_wheel/status", O_RDWR | O_CREAT, 0644);
          if (ffd == -1) {
            PLOGE("Open status file");

            goto cleanup;
          }

          char current_status[32];
          ssize_t status_len = read(ffd, current_status, sizeof(current_status) - 1);
          if (status_len > 0) {
            current_status[status_len] = '\0';

            if (str_equal(current_status, "hiding\n")) {
              LOGD("Status is already hiding, nothing to do.");

              close(ffd);

              continue;
            }
          }

          /* INFO: Seek back to beginning before writing */
          lseek(ffd, 0, SEEK_SET);
          ftruncate(ffd, 0);
          write(ffd, "hiding\n", strlen("hiding\n"));

          close(ffd);
        }
      }

      if (status == MODULE_STATUS_MIDPERFORMING) {
        pthread_mutex_lock(&process_states_lock);

        /* INFO: Process is mid-performing, just update timestamp */
        for (size_t i = 0; i < process_states_size; i++) {
          if (process_states[i].pid != ppid) continue;

          process_states[i].performed_hiding = true;

          LOGD("Updated state for process with pid %d in NextWheel execution.", ppid);

          break;
        }

        pthread_mutex_unlock(&process_states_lock);

        continue;
      }

      if (status == MODULE_STATUS_INJECTED) {
        pthread_mutex_lock(&process_states_lock);

        struct tw_process_state *tmp_states = realloc(process_states, sizeof(struct tw_process_state) * (process_states_size + 1));
        if (!tmp_states) {
          PLOGE("Failed to allocate memory for process states");

          pthread_mutex_unlock(&process_states_lock);

          goto cleanup;
        }
        process_states = tmp_states;

        process_states[process_states_size].performed_hiding = false;
        process_states[process_states_size].pid = ppid;
        process_states[process_states_size].opened_at = mono_sec_now();
        process_states_size++;

        LOGD("Started now NextWheel execution for process with pid %d. Now, %zu processes are being tracked.", ppid, process_states_size);

        pthread_mutex_unlock(&process_states_lock);
      }
    } else if (op == DAEMON_GET_MNT_STRING) {
      /* INFO: Snapshot under the lock, so a string being received by another thread
                 is never sent half written. */
      char cached_string[sizeof(mnt_string)];
      char *cached_line = NULL;

      pthread_mutex_lock(&mnt_string_lock);
      bool have_string = mnt_line != NULL && mnt_string[0] != '\0';
      if (have_string) {
        memcpy(cached_string, mnt_string, sizeof(cached_string));
        cached_line = mnt_line;
      }
      pthread_mutex_unlock(&mnt_string_lock);

      if (!have_string) {
        /* INFO: First process to hide it, so ask to provide the mnt string */
        uint8_t ret_state = 0;
        write_loop(module_fd, &ret_state, sizeof(ret_state));

        char *received_line = NULL;
        if (read_loop(module_fd, &received_line, sizeof(received_line)) == -1) {
          PLOGE("Read mnt_line");

          goto cleanup;
        }

        char received_string[sizeof(mnt_string)];
        if (read_loop(module_fd, received_string, sizeof(received_string)) == -1) {
          PLOGE("Read mnt_string");

          goto cleanup;
        }

        /* INFO: A process that failed to read it sends a NULL line. Keep waiting for
                   one that succeeds instead of caching nothing. */
        if (received_line == NULL || received_string[0] == '\0') continue;

        pthread_mutex_lock(&mnt_string_lock);
        if (mnt_line == NULL) {
          memcpy(mnt_string, received_string, sizeof(mnt_string));
          mnt_line = received_line;
        }
        pthread_mutex_unlock(&mnt_string_lock);

        continue;
      }

      /* INFO: Already have the mnt string, just send it */
      uint8_t ret_state = 1;
      write_loop(module_fd, &ret_state, sizeof(ret_state));

      /* INFO: The address of the mnt line */
      if (write_loop(module_fd, &cached_line, sizeof(cached_line)) == -1) {
        PLOGE("Write mnt_line");

        goto cleanup;
      }

      /* INFO: The content of the mnt line */
      if (write_loop(module_fd, cached_string, sizeof(cached_string)) == -1) {
        PLOGE("Write mnt_string");

        goto cleanup;
      }
    } else if (op == DAEMON_GET_RVX_MOUNTS) {
      uint32_t ppid;
      if (read_loop(module_fd, &ppid, sizeof(ppid)) == -1) {
        PLOGE("Read ppid");

        goto cleanup;
      }

      size_t process_name_len;
      if (read_loop(module_fd, &process_name_len, sizeof(process_name_len)) == -1) {
        PLOGE("Read process_name_len");

        goto cleanup;
      }

      char *process_name = (char *)malloc(process_name_len + 1);
      if (!process_name) {
        PLOGE("Failed to allocate memory for process_name");

        goto cleanup;
      }

      if (read_loop(module_fd, process_name, process_name_len) == -1) {
        PLOGE("Read process_name");

        free(process_name);

        goto cleanup;
      }

      process_name[process_name_len] = '\0';

      if (!has_rvx_checked) {
        LOGD("Getting ReVanced mounts for the first time.");

        if (!tw_rvx_modules_size) {
          DIR *dir = opendir("/data/adb/modules");
          if (!dir) {
            PLOGE("Open /data/adb/modules");

            free(process_name);

            uint8_t ret_state = 0;
            write_loop(module_fd, &ret_state, sizeof(ret_state));

            goto cleanup;
          }

          struct dirent *entry;
          while ((entry = readdir(dir)) != NULL) {
            if (entry->d_type != DT_DIR || str_equal(entry->d_name, ".") || str_equal(entry->d_name, "..")) continue;

            char path[PATH_MAX];
            snprintf(path, sizeof(path), "/data/adb/modules/%s/disable", entry->d_name);

            if (access(path, F_OK) == 0) {
              LOGI("Module %s is disabled, skipping.", entry->d_name);

              continue;
            }

            snprintf(path, sizeof(path), "/data/adb/modules/%s/tw_config", entry->d_name);

            if (access(path, F_OK) != 0) {
              LOGD("Module %s has no tw_config, skipping.", entry->d_name);

              continue;
            }

            /*
              module_type=revanced (or morphe)
              allow_umount=true
            */
            FILE *config_fp = fopen(path, "r");
            if (!config_fp) {
              PLOGE("Open tw_config for module %s", entry->d_name);

              closedir(dir);

              free(process_name);

              uint8_t ret_state = 0;
              write_loop(module_fd, &ret_state, sizeof(ret_state));

              goto cleanup;
            }

            char module_type[32] = { 0 };
            bool allow_umount = false;

            char line[256];
            while (fgets(line, sizeof(line), config_fp)) {
              if (str_starts_with(line, "module_type=")) {
                strncpy(module_type, line + strlen("module_type="), sizeof(module_type) - 1);

                module_type[strcspn(module_type, "\n")] = '\0';
              } else if (str_starts_with(line, "allow_umount=")) {
                allow_umount = strncmp(line + strlen("allow_umount="), "true", strlen("true")) == 0;
              }
            }

            fclose(config_fp);

            if ((str_equal(module_type, "revanced") || str_equal(module_type, "morphe")) && allow_umount) {
              tw_rvx_modules_size++;

              LOGD("Module %s is a %s module with umount allowed.", entry->d_name, module_type);
            }
          }

          closedir(dir);
        }

        if (tw_rvx_modules_size == 0) {
          LOGD("No ReVanced modules with umount allowed found, skipping mountinfo parsing.");

          uint8_t ret_state = 1;
          write_loop(module_fd, &ret_state, sizeof(ret_state));

          free(process_name);

          has_rvx_checked = true;

          continue;
        }

        struct mountsinfo *minfo = parse_mountinfo("/proc/self/mountinfo");
        if (!minfo) {
          PLOGE("Parse mountinfo");

          uint8_t ret_state = 0;
          write_loop(module_fd, &ret_state, sizeof(ret_state));

          goto cleanup;
        }

        LOGD("Parsed %zu mounts", minfo->size);

        for (size_t i = 0; i < minfo->size; i++) {
          struct mountinfo *mount = &minfo->mounts[i];
          if (!mount->target || !str_starts_with(mount->target, "/data/app/")) continue;

          rvx_mounts = realloc(rvx_mounts, sizeof(char *) * (rvx_mounts_size + 1));
          if (!rvx_mounts) {
            PLOGE("Failed to allocate memory for rvx_mounts");

            free_mountsinfo(minfo);

            uint8_t ret_state = 0;
            write_loop(module_fd, &ret_state, sizeof(ret_state));

            goto cleanup;
          }

          char *mount_copy = strdup(mount->target);
          if (!mount_copy) {
            PLOGE("Failed to allocate memory for mount point");

            for (size_t j = 0; j < rvx_mounts_size; j++) {
              free(rvx_mounts[j]);
            }

            free(rvx_mounts);
            rvx_mounts = NULL;
            rvx_mounts_size = 0;

            free_mountsinfo(minfo);

            uint8_t ret_state = 0;
            write_loop(module_fd, &ret_state, sizeof(ret_state));

            goto cleanup;
          }

          rvx_mounts[rvx_mounts_size] = mount_copy;
          rvx_mounts_size++;

          LOGD("Found ReVanced mount at %s", mount->target);
        }

        free_mountsinfo(minfo);

        LOGD("Found %zu ReVanced mounts", rvx_mounts_size);

        if (rvx_mounts_size == tw_rvx_modules_size) {
          LOGI("All ReVanced mounts were now found. Skipping future searches.");

          has_rvx_checked = true;
        }
      }

      LOGD("Received request to umount ReVanced mounts for process %s in namespace of %d", process_name, ppid);

      static const char rvx_prefix[] = "/data/app/~~XXXXXXXXXXXXXXXXXXXXXX==/";
      const size_t rvx_prefix_len = sizeof(rvx_prefix) - 1;

      for (size_t i = 0; i < rvx_mounts_size; i++) {
        char *rvx_mount = rvx_mounts[i];

        if (!rvx_mount) {
          continue;
        }

        if (strlen(rvx_mount) <= rvx_prefix_len) {
          LOGW("ReVanced mount %s is shorter than expected, skipping", rvx_mount);

          continue;
        }

        char *targeted_app = rvx_mount + rvx_prefix_len;
        char *hyphen = strchr(targeted_app, '-');
        bool restore_hyphen = hyphen != NULL;
        if (restore_hyphen) *hyphen = '\0';

        bool skip_mount = str_equal(process_name, targeted_app);

        if (restore_hyphen) *hyphen = '-';

        if (skip_mount) {
          LOGD("Skipping sending mount %s for process %s", rvx_mount, process_name);

          continue;
        }

        LOGD("Sending mount %s for process %s", rvx_mount, process_name);

        int new_pid = fork();
        if (new_pid == -1) {
          PLOGE("Failed to fork");

          free(process_name);
  
          goto cleanup;
        }

        if (new_pid == 0) {
          LOGI("Switching to new namespace");

          switch_mount_namespace(ppid);

          if (umount2(rvx_mount, MNT_DETACH) == -1) {
            PLOGE("Umount2");

            _exit(1);
          }

          LOGI("Umounted for namespace in child");

          _exit(0);
        }

        /* INFO: This should not be checked for errors as it can lead
                  to cases where the forked child is faster than the
                  main process, leading to "No child processes" errors
        */
        waitpid(new_pid, NULL, 0);
        errno = 0;

        LOGI("Finished umounting %s", rvx_mount);
      }

      free(process_name);

      LOGI("Umounted %zu ReVanced mounts to Zygisk module.", rvx_mounts_size);

      uint8_t ret_state = 1;
      write_loop(module_fd, &ret_state, sizeof(ret_state));

      if (!has_rvx_checked) {
        for (size_t i = 0; i < rvx_mounts_size; i++) {
          free(rvx_mounts[i]);
        }

        free(rvx_mounts);
        rvx_mounts = NULL;
        rvx_mounts_size = 0;
      }
    } else if (op == DAEMON_GOODBYE) {
      LOGI("Received goodbye operation, exiting companion.");

      goto cleanup;
    }
  }

  cleanup:
    close(module_fd);
}
