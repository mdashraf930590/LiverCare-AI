from fastapi import APIRouter

from app.api.v1 import (
    agents,
    approvals,
    audit,
    auth,
    dashboard,
    documents,
    health,
    integrations,
    notifications,
    patient360,
    patients,
    users,
    workflows,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(dashboard.router)
api_router.include_router(patients.router)
api_router.include_router(patient360.router)
api_router.include_router(documents.router)
api_router.include_router(agents.router)
api_router.include_router(workflows.router)
api_router.include_router(approvals.router)
api_router.include_router(integrations.router)
api_router.include_router(notifications.router)
api_router.include_router(audit.router)
