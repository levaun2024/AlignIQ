# council/__init__.py — AlignIQ Company-Grade 12-Agent Council Package
"""Hierarchical multi-agent sports analytics council with durable state and QA gates."""

from council.registry import AGENT_ROSTER, COUNCIL_VERSION, get_agent_meta

__all__ = ["AGENT_ROSTER", "COUNCIL_VERSION", "get_agent_meta"]
