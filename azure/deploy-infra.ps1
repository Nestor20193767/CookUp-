<#
.SYNOPSIS
    Aprovisionamiento de infraestructura gratuita (Always Free) para CookUp en Microsoft Azure.
    Sigue estrictamente las convenciones de nomenclatura del Microsoft Cloud Adoption Framework (CAF).

.DESCRIPTION
    Arquitectura alineada con tus grupos existentes (rg-luchador-rrhh / rg-jev-implementation):
      - Frontend: Azure Static Web App (Free tier) en eastus2
      - Backend:  Azure Container App (Consumption Free Grant, scale-to-zero) en eastus2
      - DB:       Azure SQL Server + Azure SQL Database (Serverless Always Free + AutoPause) en centralus

.NOTES
    Requisitos previos:
      1. Azure CLI instalado: winget install -e --id Microsoft.AzureCLI
      2. Sesión iniciada: az login
      3. Seleccionar suscripción si tienes varias: az account set --subscription "<TU_AZURE_SUBSCRIPTION_ID>"
#>

$ErrorActionPreference = "Stop"

# ==============================================================================
# 0. VARIABLES (Reemplaza estos placeholders antes de ejecutar)
# ==============================================================================
$SubscriptionId = "<TU_AZURE_SUBSCRIPTION_ID>"
$Workload       = "cookup"
$Environment    = "prod"
$AppLocation    = "eastus2"
$SqlLocation    = "centralus"
$Instance       = "001"
$UniqueSuffix   = "<TU_SUFIJO_UNICO>"

# Credenciales seguras (NO guardar valores reales aquí; usa azure/credentials.local.env)
$SqlAdminUser   = "sqladmincookup"
$SqlAdminPass   = "<TU_CLAVE_SQL_SEGURA>"
$AppAccessCode  = "<TU_PIN_PRIVADO>"

# Si tu suscripción alcanza el límite de Container Apps Environments en eastus2,
# cambia $ReuseExistingCae = $true para reutilizar cae-luchador-rrhh sin costo extra.
$ReuseExistingCae   = $false
$ExistingCaeName    = "cae-luchador-rrhh"
$ExistingCaeRg      = "rg-luchador-rrhh"

# Nomenclatura oficial Microsoft CAF: <tipo>-<carga>-<entorno>-<region>-<instancia/sufijo>
$ResourceGroup      = "rg-$Workload-$Environment-$AppLocation-$Instance"
$StaticWebAppName   = "swa-$Workload-$Environment-$AppLocation-$Instance"
$ContainerEnvName   = "cae-$Workload-$Environment-$AppLocation-$Instance"
$ContainerAppName   = "ca-$Workload-api-$Environment-$AppLocation-$Instance"
$LogWorkspaceName   = "log-$Workload-$Environment-$AppLocation-$Instance"
$SqlServerName      = "sql-$Workload-$Environment-$SqlLocation-$UniqueSuffix"
$SqlDbName          = "sqldb-$Workload-$Environment-$SqlLocation-$Instance"

Write-Host "Seleccionando suscripcion $SubscriptionId..." -ForegroundColor Cyan
az config set extension.use_dynamic_install=yes_without_prompt | Out-Null
az account set --subscription $SubscriptionId

# ==============================================================================
# 1. CREAR RESOURCE GROUP (Always Free)
# ==============================================================================
Write-Host "1/6 Creando Resource Group: $ResourceGroup..." -ForegroundColor Cyan
az group create `
  --name $ResourceGroup `
  --location $AppLocation `
  --tags workload=$Workload environment=$Environment owner=personal tier=free

# ==============================================================================
# 2. CREAR AZURE SQL SERVER + DATABASE ALWAYS FREE (en centralus + AutoPause)
# ==============================================================================
Write-Host "2/6 Creando Azure SQL Server: $SqlServerName (en $SqlLocation)..." -ForegroundColor Cyan
az sql server create `
  --name $SqlServerName `
  --resource-group $ResourceGroup `
  --location $SqlLocation `
  --admin-user $SqlAdminUser `
  --admin-password $SqlAdminPass

# Permitir tráfico desde servicios de Azure (tu Container App)
az sql server firewall-rule create `
  --resource-group $ResourceGroup `
  --server $SqlServerName `
  --name "AllowAzureServices" `
  --start-ip-address 0.0.0.0 `
  --end-ip-address 0.0.0.0

Write-Host "3/6 Creando Azure SQL Database Always Free (AutoPause): $SqlDbName..." -ForegroundColor Cyan
az sql db create `
  --resource-group $ResourceGroup `
  --server $SqlServerName `
  --name $SqlDbName `
  --edition GeneralPurpose `
  --family Gen5 `
  --capacity 2 `
  --compute-model Serverless `
  --auto-pause-delay 60 `
  --use-free-limit true `
  --free-limit-exhaustion-behavior AutoPause

# ==============================================================================
# 3. CREAR CONTAINER APPS ENVIRONMENT (o reutilizar el existente)
# ==============================================================================
if ($ReuseExistingCae) {
    Write-Host "4/6 Reutilizando Container Apps Environment existente: $ExistingCaeName..." -ForegroundColor Yellow
    $CaeId = az containerapp env show `
      --name $ExistingCaeName `
      --resource-group $ExistingCaeRg `
      --query id -o tsv
} else {
    Write-Host "4/6 Creando Log Analytics + Container Apps Environment: $ContainerEnvName..." -ForegroundColor Cyan
    az monitor log-analytics workspace create `
      --workspace-name $LogWorkspaceName `
      --resource-group $ResourceGroup `
      --location $AppLocation `
      --quota 0.1

    $LogCustomerId = az monitor log-analytics workspace show `
      --workspace-name $LogWorkspaceName `
      --resource-group $ResourceGroup `
      --query customerId -o tsv

    $LogSharedKey = az monitor log-analytics workspace get-shared-keys `
      --workspace-name $LogWorkspaceName `
      --resource-group $ResourceGroup `
      --query primarySharedKey -o tsv

    az containerapp env create `
      --name $ContainerEnvName `
      --resource-group $ResourceGroup `
      --location $AppLocation `
      --logs-workspace-id $LogCustomerId `
      --logs-workspace-key $LogSharedKey

    $CaeId = az containerapp env show `
      --name $ContainerEnvName `
      --resource-group $ResourceGroup `
      --query id -o tsv
}

# ==============================================================================
# 4. CREAR AZURE CONTAINER APP PARA EL BACKEND FASTAPI (Scale-to-Zero = $0)
#    Usa imagen placeholder inicial; luego GitHub Actions publica desde ghcr.io gratis.
# ==============================================================================
Write-Host "5/6 Creando Azure Container App (scale-to-zero): $ContainerAppName..." -ForegroundColor Cyan
az containerapp create `
  --name $ContainerAppName `
  --resource-group $ResourceGroup `
  --environment $CaeId `
  --image "mcr.microsoft.com/k8se/quickstart:latest" `
  --target-port 8000 `
  --ingress external `
  --min-replicas 0 `
  --max-replicas 1 `
  --cpu 0.25 `
  --memory 0.5Gi `
  --secrets "sql-password=$SqlAdminPass" "app-access-code=$AppAccessCode" `
  --env-vars `
    "SQL_SERVER=$SqlServerName.database.windows.net" `
    "SQL_DATABASE=$SqlDbName" `
    "SQL_USER=$SqlAdminUser" `
    "SQL_PASSWORD=secretref:sql-password" `
    "APP_ACCESS_CODE=secretref:app-access-code"

$ApiFqdn = az containerapp show `
  --name $ContainerAppName `
  --resource-group $ResourceGroup `
  --query properties.configuration.ingress.fqdn -o tsv

# ==============================================================================
# 5. CREAR AZURE STATIC WEB APP (Free Tier = $0 Always Free)
# ==============================================================================
Write-Host "6/6 Creando Azure Static Web App (Free): $StaticWebAppName..." -ForegroundColor Cyan
az staticwebapp create `
  --name $StaticWebAppName `
  --resource-group $ResourceGroup `
  --location $AppLocation `
  --sku Free

$SwaHost = az staticwebapp show `
  --name $StaticWebAppName `
  --resource-group $ResourceGroup `
  --query defaultHostname -o tsv

$SwaDeployToken = az staticwebapp secrets list `
  --name $StaticWebAppName `
  --resource-group $ResourceGroup `
  --query properties.apiKey -o tsv

# Actualizar CORS en Container App con el dominio exacto de la Static Web App
az containerapp update `
  --name $ContainerAppName `
  --resource-group $ResourceGroup `
  --set-env-vars "ALLOWED_ORIGINS=https://$SwaHost,http://localhost:5173"

Write-Host ""
Write-Host "========================================================================" -ForegroundColor Green
Write-Host " INFRAESTRUCTURA COOKUP CREADA EXITOSAMENTE (CAPA GRATUITA AZURE)" -ForegroundColor Green
Write-Host "========================================================================" -ForegroundColor Green
Write-Host " Resource Group : $ResourceGroup"
Write-Host " Frontend (SWA) : https://$SwaHost"
Write-Host " Backend  (API) : https://$ApiFqdn"
Write-Host " Azure SQL DB   : $SqlServerName.database.windows.net / $SqlDbName"
Write-Host ""
Write-Host " Guarda estos Secrets en tu repo de GitHub para despliegue automatico:" -ForegroundColor Yellow
Write-Host "   VITE_API_URL                       = https://$ApiFqdn"
Write-Host "   AZURE_STATIC_WEB_APPS_API_TOKEN    = $SwaDeployToken"
Write-Host "========================================================================" -ForegroundColor Green
