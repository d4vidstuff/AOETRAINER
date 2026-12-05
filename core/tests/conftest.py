from pathlib import Path

import pytest

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture(scope="session")
def complete_replay() -> Path:
    return FIXTURES / "de-66.6.aoe2record"


@pytest.fixture(scope="session")
def incomplete_replay() -> Path:
    return FIXTURES / "de-62.0.aoe2record"
