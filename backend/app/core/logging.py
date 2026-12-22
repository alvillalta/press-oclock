"""Logging tracebackconfiguration for the application."""

import logging


def get_logger(name: str | None = None) -> logging.Logger:
    """Get a logger instance."""
    return logging.getLogger(name or __name__)
