# RepFuel AI — One-command launcher (Backend FastAPI + Frontend Vite)
Write-Host "Starting RepFuel AI..." -ForegroundColor Green

$backendJob = Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot'; uvicorn backend.main:app --reload --port 8000" -PassThru
Start-Sleep -Seconds 2
$frontendJob = Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\frontend'; npm run dev" -PassThru

Write-Host "Backend API:  http://127.0.0.1:8000/docs" -ForegroundColor Cyan
Write-Host "Frontend Web: http://localhost:5173" -ForegroundColor Yellow
