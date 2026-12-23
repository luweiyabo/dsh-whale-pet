/**
 * 生成给 PowerShell 粘贴执行的插件安装命令。
 * 使用单引号避免 `$`、反引号等被 PowerShell 插值；内嵌单引号按 PS 规则双写。
 */
export function quotePowerShell(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

export function installCommandFor(destination) {
  return `dsh plugin --profile web add ${quotePowerShell(destination)}`;
}
