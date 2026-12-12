#requires -Version 5.1
[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)]
    [string] $Config,
    [switch] $Registrar,
    [ValidatePattern('^([01]\d|2[0-3]):[0-5]\d$')]
    [string] $Horario = '02:30'
)

$ErrorActionPreference = 'Stop'
$configPath = (Resolve-Path -LiteralPath $Config).Path
$settings = Get-Content -Raw -LiteralPath $configPath | ConvertFrom-Json
$environmentName = ([string]$settings.ambiente).ToLowerInvariant()
$projectRefs = @{
    producao = 'honkpcgnwvlymbtmqrnv'
    homologacao = 'hkzjgnnzqtfvpvckghzz'
}
if (-not $projectRefs.ContainsKey($environmentName)) {
    throw 'Use ambiente producao ou homologacao.'
}

function Resolve-LocalFile([string]$Value) {
    if (-not [IO.Path]::IsPathRooted($Value)) {
        throw 'Informe caminhos absolutos para os arquivos libpq.'
    }
    $file = Get-Item -LiteralPath $Value
    if ($file.PSIsContainer) { throw 'O caminho informado deve apontar para um arquivo.' }
    return $file.FullName
}

$serviceFile = Resolve-LocalFile ([string]$settings.arquivoServico)
$passwordFile = Resolve-LocalFile ([string]$settings.arquivoSenha)
$destination = [string]$settings.destino
$recipient = [string]$settings.destinatarioAge
if (-not [IO.Path]::IsPathRooted($destination) -or $recipient -cnotmatch '^age1[0-9a-z]{58}$') {
    throw 'Informe um destino absoluto e a chave publica age do cofre.'
}

$serviceName = "ciclo-privado-$environmentName"
$entries = @{}
$section = ''
foreach ($line in (Get-Content -LiteralPath $serviceFile)) {
    if ($line -match '^\s*\[([^\]]+)\]\s*$') {
        $section = $Matches[1]
    } elseif ($section -eq $serviceName -and $line -match '^\s*(\w+)\s*=\s*(.*?)\s*$') {
        $entries[$Matches[1]] = $Matches[2]
    }
}

$project = $projectRefs[$environmentName]
$direct = $entries.host -eq "db.$project.supabase.co"
$pooler = $entries.host -match '^[0-9a-z.-]+\.pooler\.supabase\.com$' -and
    $entries.user -like "*.$project" -and $entries.port -eq '5432'
if ((-not $direct -and -not $pooler) -or $entries.hostaddr -or
    $entries.dbname -ne 'postgres' -or $entries.sslmode -ne 'verify-full') {
    throw 'O servico libpq deve identificar o projeto Privado escolhido e usar PostgreSQL com TLS verify-full.'
}

if ($Registrar) {
    $taskName = "Ciclo de Estudos Privado - Backup $environmentName"
    if ($PSCmdlet.ShouldProcess($taskName, "Registrar tarefa diaria as $Horario")) {
        if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
            throw 'Ja existe uma tarefa com esse nome. Revise a tarefa existente antes de substitui-la.'
        }
        $shellPath = (Get-Process -Id $PID).Path
        $arguments = '-NoLogo -NoProfile -NonInteractive -File "{0}" -Config "{1}"' -f $PSCommandPath, $configPath
        $action = New-ScheduledTaskAction -Execute $shellPath -Argument $arguments -WorkingDirectory $PSScriptRoot
        $at = [DateTime]::ParseExact($Horario, 'HH:mm', [Globalization.CultureInfo]::InvariantCulture)
        $trigger = New-ScheduledTaskTrigger -Daily -At $at
        $userName = [Security.Principal.WindowsIdentity]::GetCurrent().Name
        $principal = New-ScheduledTaskPrincipal -UserId $userName -LogonType Interactive -RunLevel Limited
        $taskSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -RunOnlyIfNetworkAvailable
        Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $taskSettings
    }
    return
}

$node = Get-Command node -CommandType Application
Get-Command pg_dump, age -CommandType Application | Out-Null
$variables = @{
    PGSERVICE = $serviceName
    PGSERVICEFILE = $serviceFile
    PGPASSFILE = $passwordFile
    PGHOSTADDR = $null
    PGPASSWORD = $null
    CICLO_BACKUP_DIR = $destination
    CICLO_BACKUP_RECIPIENT = $recipient
}
$previous = @{}
try {
    foreach ($name in $variables.Keys) {
        $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
        [Environment]::SetEnvironmentVariable($name, $variables[$name], 'Process')
    }
    & $node.Source (Join-Path $PSScriptRoot 'backup-db.mjs')
    if ($LASTEXITCODE -ne 0) { throw "Backup terminou com codigo $LASTEXITCODE." }
} finally {
    foreach ($name in $previous.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process')
    }
}
