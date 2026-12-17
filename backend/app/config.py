import os
from zoneinfo import ZoneInfo

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://lp_user:lp_secret_change_me@db:5432/lp_worklog")
STORE_NAME = os.getenv("STORE_NAME", "David Jones Chadstone")
STORE_CODE = os.getenv("STORE_CODE", "3206")
TIMEZONE_NAME = os.getenv("TIMEZONE", "Australia/Melbourne")
LOCAL_TZ = ZoneInfo(TIMEZONE_NAME)
FLOORS = [f.strip() for f in os.getenv("FLOORS", "L1,G,LG").split(",") if f.strip()]
OPERATORS = [o.strip() for o in os.getenv("OPERATORS", "Steve,Helen,Anil,Majid,Muhammad,Security").split(",") if o.strip()]
DEFAULT_FLOOR_MAP = os.getenv(
    "FLOOR_MAP",
    (
        "L1: CCTV room, ISF Customer Service, Manchester, Toys, Kids Clothing (Kids fitting room), Homewares, Gifts (Christmas Shop), Dinnerware.\n"
        "G: Women's Fashion, Beauty, Accessories, Dock. Fitting rooms: Young Women's Fashion, Sportscraft, Trenery, concession brand fitting rooms.\n"
        "LG: Men's Wear, Men's Accessories, Men's Shoes, Women's Shoes, Suiting, Women's Intimates, Hosiery, Customer toilets. "
        "Fitting rooms: Women's Intimates, Nautica, Suiting, Boss, Denim / Triple POS."
    ),
)

SHARED_PASSWORD = os.getenv("SHARED_PASSWORD", "changeme-lp-office")
SESSION_SECRET = os.getenv("SESSION_SECRET", "dev-session-secret")
API_KEY = os.getenv("API_KEY", "dev-api-key")

HERMES_API_URL = os.getenv("HERMES_API_URL", "http://host.docker.internal:8642/v1").rstrip("/")
HERMES_API_KEY = os.getenv("HERMES_API_KEY", "")
HERMES_MODEL = os.getenv("HERMES_MODEL", "hermes-agent")
LP_WORKLOG_SELF_URL = os.getenv("LP_WORKLOG_SELF_URL", "http://127.0.0.1:8780").rstrip("/")

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "/app/uploads")
BACKUP_DIR = os.getenv("BACKUP_DIR", "/app/backups")

STAGES = [
    {
        "id": "observation",
        "step": 1,
        "label": "Observation",
        "short_label": "1. Observation",
        "color": "#3b82f6",
        "badge_bg": "rgba(59, 130, 246, 0.16)",
        "badge_border": "rgba(59, 130, 246, 0.45)",
        "badge_text": "#60a5fa",
        "description": "Initial floor sighting, staff report, or live note.",
        "is_open": True,
        "tba": False,
    },
    {
        "id": "cctv_review",
        "step": 2,
        "label": "CCTV Review",
        "short_label": "2. CCTV Review",
        "color": "#f59e0b",
        "badge_bg": "rgba(245, 158, 11, 0.16)",
        "badge_border": "rgba(245, 158, 11, 0.45)",
        "badge_text": "#fbbf24",
        "description": "Footage review required (EAS activation, suspicious exit, return check).",
        "is_open": True,
        "tba": False,
    },
    {
        "id": "gathering_evidence",
        "step": 3,
        "label": "Gathering Evidence",
        "short_label": "3. Gathering Evidence",
        "color": "#f97316",
        "badge_bg": "rgba(249, 115, 22, 0.16)",
        "badge_border": "rgba(249, 115, 22, 0.45)",
        "badge_text": "#fb923c",
        "description": "Pulling clips, POS/receipt checks, label photos, DJ Style #, item values.",
        "is_open": True,
        "tba": False,
    },
    {
        "id": "auror_report",
        "step": 4,
        "label": "Auror Report Pending",
        "short_label": "4. Auror Pending",
        "color": "#a855f7",
        "badge_bg": "rgba(168, 85, 247, 0.16)",
        "badge_border": "rgba(168, 85, 247, 0.45)",
        "badge_text": "#c084fc",
        "description": "Pending Auror lodge — report still needs to be created.",
        "is_open": True,
        "tba": False,
    },
    {
        "id": "facial_recognition",
        "step": 5,
        "label": "Facial Recognition Report [TBA]",
        "short_label": "5. FR Report [TBA]",
        "color": "#14b8a6",
        "badge_bg": "rgba(20, 184, 166, 0.16)",
        "badge_border": "rgba(20, 184, 166, 0.45)",
        "badge_text": "#2dd4bf",
        "description": "Upcoming: Facial recognition match & cross-store report.",
        "is_open": True,
        "tba": True,
    },
    {
        "id": "closed",
        "step": 6,
        "label": "Closed / NFA",
        "short_label": "Closed / NFA",
        "color": "#64748b",
        "badge_bg": "rgba(100, 116, 139, 0.16)",
        "badge_border": "rgba(100, 116, 139, 0.4)",
        "badge_text": "#94a3b8",
        "description": "Completed, Auror Created (NFA), or no further action required.",
        "is_open": False,
        "tba": False,
    },
]

STAGE_IDS = {s["id"] for s in STAGES}

DEFAULT_THEME = {
    "name": "enterprise blue",
    "source_url": "https://tweakcn.com/r/themes/cmoywv3xi000004joegevhg1g",
    "cssVars": {
        "theme": {
            "font-sans": "'Inter', sans-serif",
            "font-mono": "'JetBrains Mono', monospace",
            "font-serif": "'Merriweather', serif",
            "radius": "1.4rem",
            "tracking-normal": "-0.01em",
        },
        "light": {
            "background": "oklch(0.9946 0.0026 286.3519)",
            "foreground": "oklch(0.1615 0.0105 285.1663)",
            "card": "oklch(1.0000 0 0)",
            "card-foreground": "oklch(0.1615 0.0105 285.1663)",
            "popover": "oklch(1.0000 0 0)",
            "popover-foreground": "oklch(0.1615 0.0105 285.1663)",
            "primary": "oklch(0.5828 0.2188 258.8797)",
            "primary-foreground": "oklch(0.9670 0.0029 264.5419)",
            "secondary": "oklch(0.9518 0.0231 277.9569)",
            "secondary-foreground": "oklch(0.4446 0.0983 268.5283)",
            "muted": "oklch(0.9601 0.0093 286.2229)",
            "muted-foreground": "oklch(0.5052 0.0379 284.9640)",
            "accent": "oklch(0.9712 0.0136 258.3446)",
            "accent-foreground": "oklch(0.6081 0.2114 266.2130)",
            "destructive": "oklch(0.6368 0.2078 25.3313)",
            "destructive-foreground": "oklch(0.9842 0.0034 247.8575)",
            "border": "oklch(0.9163 0.0162 286.0759)",
            "input": "oklch(0.9163 0.0162 286.0759)",
            "ring": "oklch(0.5565 0.2430 261.9529)",
            "radius": "1.4rem",
            "sidebar": "oklch(0.9946 0.0026 286.3519)",
            "sidebar-foreground": "oklch(0.1615 0.0105 285.1663)",
            "sidebar-primary": "oklch(0.5828 0.2188 258.8797)",
            "sidebar-primary-foreground": "oklch(1.0000 0 0)",
            "sidebar-accent": "oklch(0.9634 0.0175 279.0619)",
            "sidebar-accent-foreground": "oklch(0.6256 0.2009 264.0684)",
            "sidebar-border": "oklch(0.9163 0.0162 286.0759)",
            "sidebar-ring": "oklch(0.5828 0.2188 258.8797)",
        },
        "dark": {
            "background": "oklch(0.1440 0.0028 247.0906)",
            "foreground": "oklch(0.9643 0.0083 271.3283)",
            "card": "oklch(0.1809 0.0052 248.1162)",
            "card-foreground": "oklch(0.9643 0.0083 271.3283)",
            "popover": "oklch(0.1899 0.0051 248.0992)",
            "popover-foreground": "oklch(0.9643 0.0083 271.3283)",
            "primary": "oklch(0.5828 0.2188 258.8797)",
            "primary-foreground": "oklch(1.0000 0 0)",
            "secondary": "oklch(0.2673 0.0433 266.5444)",
            "secondary-foreground": "oklch(0.8818 0.0577 274.3908)",
            "muted": "oklch(0.2303 0.0125 264.2926)",
            "muted-foreground": "oklch(0.7364 0.0183 248.0773)",
            "accent": "oklch(0.3071 0.0440 265.8618)",
            "accent-foreground": "oklch(0.8761 0.0629 250.7253)",
            "destructive": "oklch(0.5260 0.2086 27.2595)",
            "destructive-foreground": "oklch(1.0000 0 0)",
            "border": "oklch(0.2258 0.0025 247.9355)",
            "input": "oklch(0.2989 0.0165 275.4735)",
            "ring": "oklch(0.7034 0.1543 265.1217)",
            "radius": "1.4rem",
            "sidebar": "oklch(0.1809 0.0052 248.1162)",
            "sidebar-foreground": "oklch(0.9197 0.0040 286.3202)",
            "sidebar-primary": "oklch(0.6610 0.1822 256.5730)",
            "sidebar-primary-foreground": "oklch(1.0000 0 0)",
            "sidebar-accent": "oklch(0.2753 0.0392 259.3583)",
            "sidebar-accent-foreground": "oklch(0.8877 0.0543 270.3821)",
            "sidebar-border": "oklch(0.2793 0.0034 228.9134)",
            "sidebar-ring": "oklch(0.7429 0.1344 255.6155)",
        },
    },
}
