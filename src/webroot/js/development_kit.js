/* INFO: Canned answers for opening the WebUI in a desktop browser, where there is no
           KernelSU bridge. Every other command fails like a missing binary would. */
const developmentResponse = {
  'cat /data/adb/treat_wheel/state': {
    errno: 0,
    stdout: 'disable_revanced_mounts_umount=true\ndisable_denylist_logic_inversion=true',
    stderr: ''
  },
  'cat /data/adb/treat_wheel/status': {
    errno: 0,
    stdout: 'hiding',
    stderr: ''
  },
  'cat /data/adb/modules/treat_wheel/module.prop': {
    errno: 0,
    stdout: 'id=treat_wheel\nversion=1.2.3\nname=NextWheel\nversionCode=123\nauthor=ifoknr & ThePedroo\n',
    stderr: ''
  },
  '/data/adb/ksud debug version': {
    errno: 0,
    stdout: 'Kernel Version: 12345',
    stderr: ''
  }
}

export function getDevelopmentExecResponse(command) {
  if (developmentResponse[command]) {
    return developmentResponse[command]
  }

  return { errno: -1, stdout: '', stderr: 'Command not found in development response' }
}
