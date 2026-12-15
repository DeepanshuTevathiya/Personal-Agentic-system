"""Evaluate Laya routing on independent and conversation-context datasets."""
from __future__ import annotations

import csv
import json
import sys
from functools import lru_cache
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.graph.routing import MODEL_DIR, ROUTING_QUESTIONS

EVAL_DIR = ROOT / "evals" / "component_evals"
LABELS = ("health", "productivity", "both", "general")


def _load_csv(path: Path) -> list[dict[str, str]]:
    """Read labeled examples without changing their text or labels."""
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def _contextualize(context: str, message: str) -> str:
    """Represent context for today's single-string Laya interface."""
    return message if not context.strip() else (
        f"Conversation context (older turns first):\n{context.strip()}\n\n"
        f"Latest user message:\n{message.strip()}"
    )


@lru_cache(maxsize=1)
def _router():
    """Load the local trained classifier once for both datasets."""
    from laya import Router

    return Router(models={"nexus_router": str(MODEL_DIR)})


def _predict(text: str) -> tuple[str, dict[str, float], float]:
    """Return top label, class scores, and the top-two confidence margin."""
    result = _router().predict(
        {"user_message": text}, ROUTING_QUESTIONS, model="nexus_router"
    )
    probabilities = result["answers"]["request_type"]["probabilities"]
    ranked = sorted(probabilities.items(), key=lambda item: item[1], reverse=True)
    if len(ranked) < 2:
        raise ValueError("Laya returned fewer than two class probabilities.")
    return ranked[0][0], probabilities, ranked[0][1] - ranked[1][1]


def _independent_val_path() -> Path:
    for candidate in (
        ROOT / "data" / "v2" / "data_files" / "validation.csv",
        ROOT / "data" / "v2" / "validation.csv",
        ROOT / "data" / "validation.csv",
        ROOT / "data" / "v1" / "data_files" / "validation.csv",
        ROOT / "data" / "v1" / "validation.csv",
    ):
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(
        "Could not find validation.csv in data/v2/data_files/, data/v2/, data/, data/v1/data_files/, or data/v1/."
    )


def run(mode: str) -> dict[str, Any]:
    """Score one Laya dataset and save per-label and error details."""
    data_path = _independent_val_path() if mode == "independent" else (EVAL_DIR / "laya_context.csv")
    rows = _load_csv(data_path)
    if mode == "independent":
        rows = [row for row in rows if not (row.get("context") or "").strip()]
    if not rows:
        raise ValueError(f"No evaluation examples found in {data_path}")

    confusion = {label: {predicted: 0 for predicted in LABELS} for label in LABELS}
    per_label = {label: {"support": 0, "correct": 0} for label in LABELS}
    predictions = []
    for row in rows:
        message = row["message"].strip()
        expected = row["request_type"].strip().lower()
        if not message or expected not in LABELS:
            raise ValueError(f"Invalid labeled example: {row}")
        model_input = message if mode == "independent" else _contextualize(row.get("context", ""), message)
        actual, probabilities, margin = _predict(model_input)
        correct = expected == actual
        confusion[expected][actual] += 1
        per_label[expected]["support"] += 1
        per_label[expected]["correct"] += int(correct)
        predictions.append({
            "id": row.get("id"), "message": message, "expected": expected,
            "predicted": actual, "correct": correct, "margin": margin,
            "probabilities": probabilities,
        })

    for label in LABELS:
        support = per_label[label]["support"]
        tp = per_label[label]["correct"]
        predicted_total = sum(confusion[expected][label] for expected in LABELS)
        recall = tp / support if support else 0.0
        precision = tp / predicted_total if predicted_total else 0.0
        f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) else 0.0
        per_label[label]["accuracy"] = recall
        per_label[label]["precision"] = precision
        per_label[label]["recall"] = recall
        per_label[label]["f1"] = f1
    report = {
        "mode": mode,
        "sample_count": len(rows),
        "accuracy": sum(item["correct"] for item in predictions) / len(rows),
        "macro_recall": sum(per_label[label]["recall"] for label in LABELS) / len(LABELS),
        "macro_f1": sum(per_label[label]["f1"] for label in LABELS) / len(LABELS),
        "fallback_margin_under_0_10_rate": sum(item["margin"] < 0.10 for item in predictions) / len(rows),
        "per_label": per_label,
        "confusion_matrix_rows_expected_columns_predicted": confusion,
        "errors": [item for item in predictions if not item["correct"]],
        "predictions": predictions,
    }
    output_dir = EVAL_DIR / "results"
    output_dir.mkdir(parents=True, exist_ok=True)
    output = output_dir / f"laya_{mode}.json"
    output.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({key: value for key, value in report.items() if key not in {"errors", "predictions"}}, indent=2))
    print(f"Laya {mode} details saved to {output}")
    return report
