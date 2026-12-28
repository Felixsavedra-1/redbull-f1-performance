import datetime

DEFAULT_START_YEAR = 2015
DEFAULT_END_YEAR = datetime.date.today().year
FIRST_LAP_DATA_YEAR = 2023
DNF_POSITION_ORDER = 999

# Why a car failed to finish, from results.status. Anything not listed (mostly the API's
# bare "Retired") counts as unrecorded, so a new status never inflates another cause.
DNF_CAUSES: dict[str, frozenset[str]] = {
    "crash": frozenset({
        "Accident", "Collision", "Collision damage", "Damage", "Spun off",
    }),
    "mechanical": frozenset({
        "Battery", "Brake duct", "Brakes", "Cooling system", "Differential", "Driveshaft", "ERS",
        "Electrical", "Electronics", "Engine", "Exhaust", "Front wing", "Fuel leak", "Fuel pressure",
        "Fuel pump", "Fuel system", "Gearbox", "Hydraulics", "Mechanical", "Oil leak", "Oil pressure",
        "Out of fuel", "Overheating", "Power Unit", "Power loss", "Radiator", "Rear wing", "Spark plugs",
        "Steering", "Suspension", "Throttle", "Transmission", "Turbo", "Undertray", "Vibrations",
        "Water leak", "Water pressure", "Water pump", "Wheel", "Wheel nut",
    }),
    "other": frozenset({
        "Debris", "Disqualified", "Excluded", "Illness", "Puncture", "Seat", "Tyre",
    }),
}

# Points the FIA took off a constructor's total without changing any race result.
POINTS_DEDUCTIONS: dict[tuple[int, str], float] = {(2020, "racing_point"): 15.0}

try:
    from config import TEAM_CONFIG  # type: ignore[import]
    TEAM_REFS: list[str] = TEAM_CONFIG["family_refs"]
    TEAM_NAME: str = TEAM_CONFIG["name"]
    TEAM_COLORS: dict = TEAM_CONFIG.get("colors", {})
except ImportError:
    TEAM_REFS = ["red_bull"]
    TEAM_NAME = "Oracle Red Bull Racing"
    TEAM_COLORS = {}
except KeyError as e:
    raise KeyError(f"config.py is present but missing required key: {e}") from e

TEAM_COLORS.setdefault("primary", "#1E41FF")
TEAM_COLORS.setdefault("accent",  "#D6203F")
TEAM_COLORS.setdefault("neutral", "#9DA3A8")
