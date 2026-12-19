"""Keep the earlier local preview command working with the ballot service."""
import os
from pathlib import Path

if __name__ == "__main__":
    os.execlp("node", "node", str(Path(__file__).with_suffix(".mjs")))
