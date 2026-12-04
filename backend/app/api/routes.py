from fastapi import APIRouter

from .routers import admin, analytics, auth, quality, reminders, stations_devices, submissions, telemetry
from .routers.admin import *
from .routers.analytics import *
from .routers.auth import *
from .routers.quality import *
from .routers.reminders import *
from .routers.stations_devices import *
from .routers.submissions import *
from .routers.telemetry import *

router = APIRouter(prefix="/api")

for domain_router in (admin.router, analytics.router, auth.router, quality.router, reminders.router, stations_devices.router, submissions.router, telemetry.router):
    router.include_router(domain_router)
