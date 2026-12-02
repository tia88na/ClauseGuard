"""ClauseGuard data entry point. Run `python data.py --help`. No LLM calls."""
from src.data.processing import process_document, process_text, normalize_text
from src.data.cli import main

__all__ = ["process_document", "process_text", "normalize_text"]

if __name__ == "__main__":
    main()
