const xml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
export function databaseBackupTaskXml(node: string, runner: string, workingDirectory: string, user = `${process.env.USERDOMAIN || '.'}\\${process.env.USERNAME || 'BackupOperator'}`) {
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
<RegistrationInfo><Description>Union Traders database-only backup. Daily 02:00 Asia/Karachi (UTC+05:00). Operator must configure and authorize the dedicated Windows identity.</Description></RegistrationInfo>
<Triggers><CalendarTrigger><StartBoundary>2026-12-27T02:00:00+05:00</StartBoundary><Enabled>true</Enabled><ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay></CalendarTrigger></Triggers>
<Principals><Principal id="BackupOperator"><UserId>${xml(user)}</UserId><LogonType>Password</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
<Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><StartWhenAvailable>true</StartWhenAvailable><WakeToRun>true</WakeToRun><ExecutionTimeLimit>PT45M</ExecutionTimeLimit><RestartOnFailure><Interval>PT15M</Interval><Count>3</Count></RestartOnFailure></Settings>
<Actions Context="BackupOperator"><Exec><Command>${xml(node)}</Command><Arguments>&quot;${xml(runner)}&quot; scheduled</Arguments><WorkingDirectory>${xml(workingDirectory)}</WorkingDirectory></Exec></Actions></Task>`;
}
