"""Knowledge graph definitions and utility helpers for LearnIQ."""

from __future__ import annotations

from typing import Any

KNOWLEDGE_GRAPH: dict[str, dict[str, Any]] = {
    "ml_1": {
        "id": "ml_1",
        "title": "Data Preprocessing",
        "prereqs": [],
        "bloom_level": 1,
        "domain": "Machine Learning",
        "position": {"x": 50, "y": 200},
        "fallback": {
            "question": "A model is trained on a dataset where one feature ranges from 0 to 1 and another from 0 to 1,000,000. Which preprocessing step is most important for gradient-based models?",
            "options": [
                "Standardize or normalize numeric features so gradient steps are well-scaled",
                "Drop the feature with larger magnitude because it dominates learning",
                "Only one-hot encode all numeric features into bins",
                "Duplicate small-range features to match large-range magnitude",
            ],
            "answer": "Standardize or normalize numeric features so gradient steps are well-scaled",
            "explanation": "Gradient-based optimizers assume comparable feature scales for stable updates. Without scaling, one large-range feature can dominate the loss landscape. Standardization or normalization improves convergence and training stability.",
        },
        "misconceptions": [
            {
                "id": "ml_1_m1",
                "name": "Scale Irrelevance Myth",
                "trigger_keywords": ["same units", "does not matter", "magnitude irrelevant", "raw values"],
                "explanation": "The student assumes optimization behaves the same regardless of feature scale, so preprocessing is optional.",
                "micro_lesson": "Climbing a hill with one giant step size in x and tiny steps in y causes zig-zagging, not smooth progress.",
            },
            {
                "id": "ml_1_m2",
                "name": "Encoding Everything Fallacy",
                "trigger_keywords": ["one-hot all", "bin all numbers", "categorical everything"],
                "explanation": "The student confuses categorical encoding with numeric scaling and applies one-hot encoding where it destroys ordinal information.",
                "micro_lesson": "Replacing a thermometer reading with a list of category flags is like replacing a ruler with color labels.",
            },
            {
                "id": "ml_1_m3",
                "name": "Leakage Blindness",
                "trigger_keywords": ["fit scaler before split", "use full data stats", "global normalization"],
                "explanation": "The student applies preprocessing using statistics from the full dataset, leaking test information into training.",
                "micro_lesson": "Studying the answer key before the exam inflates your score but hides real performance.",
            },
        ],
    },
    "ml_2": {
        "id": "ml_2",
        "title": "Supervised Learning",
        "prereqs": ["ml_1"],
        "bloom_level": 2,
        "domain": "Machine Learning",
        "position": {"x": 280, "y": 80},
        "fallback": {
            "question": "A spam classifier predicts labels from emails with known outcomes. Which statement best describes supervised learning in this context?",
            "options": [
                "It learns a mapping from labeled examples to predict unseen labels",
                "It groups emails by similarity without using labels",
                "It searches for rules without any training data",
                "It only memorizes training labels and cannot generalize",
            ],
            "answer": "It learns a mapping from labeled examples to predict unseen labels",
            "explanation": "Supervised learning uses labeled pairs (input, target) to learn predictive patterns. The objective is generalization to new unseen data, not just memorization. Proper validation checks whether the mapping transfers beyond the training set.",
        },
        "misconceptions": [
            {
                "id": "ml_2_m1",
                "name": "Memorization Equals Learning",
                "trigger_keywords": ["memorize", "store labels", "lookup table", "exact match"],
                "explanation": "The student equates high training performance with true learning and ignores generalization behavior.",
                "micro_lesson": "Knowing every practice question answer by heart is different from solving new exam questions.",
            },
            {
                "id": "ml_2_m2",
                "name": "Label Optional Confusion",
                "trigger_keywords": ["no labels", "unsupervised same", "labels not needed"],
                "explanation": "The student mixes supervised and unsupervised paradigms and assumes labels are optional in supervised tasks.",
                "micro_lesson": "A coach cannot score your shooting accuracy if there is no target to compare against.",
            },
            {
                "id": "ml_2_m3",
                "name": "Accuracy-Sufficiency Fallacy",
                "trigger_keywords": ["accuracy enough", "single metric", "class imbalance ignored"],
                "explanation": "The student thinks overall accuracy alone is always a complete performance signal, even in imbalanced tasks.",
                "micro_lesson": "If 95% of emails are ham, always predicting ham looks accurate but fails at catching spam.",
            },
        ],
    },
    "ml_3": {
        "id": "ml_3",
        "title": "Unsupervised Learning",
        "prereqs": ["ml_1"],
        "bloom_level": 2,
        "domain": "Machine Learning",
        "position": {"x": 280, "y": 320},
        "fallback": {
            "question": "You have customer behavior data with no labels and want to discover natural groupings. Which method is most aligned with this goal?",
            "options": [
                "Clustering to identify latent customer segments",
                "Logistic regression to predict known class labels",
                "Decision tree classification with labeled targets",
                "Cross-entropy minimization on annotated outcomes",
            ],
            "answer": "Clustering to identify latent customer segments",
            "explanation": "Unsupervised learning is used when labels are unavailable and structure must be inferred from the data itself. Clustering reveals latent groups based on similarity patterns. It is exploratory and does not require predefined class targets.",
        },
        "misconceptions": [
            {
                "id": "ml_3_m1",
                "name": "Unsupervised Means Random",
                "trigger_keywords": ["random grouping", "no objective", "arbitrary clusters"],
                "explanation": "The student assumes unsupervised methods have no optimization objective and produce arbitrary outputs.",
                "micro_lesson": "Organizing books by topic without labels still follows meaningful similarity, not randomness.",
            },
            {
                "id": "ml_3_m2",
                "name": "Cluster-Equals-Class Assumption",
                "trigger_keywords": ["clusters are labels", "same as classes", "true class count"],
                "explanation": "The student treats discovered clusters as guaranteed ground-truth classes, ignoring representation and metric effects.",
                "micro_lesson": "People can be grouped by age, profession, or hobbies; each grouping is valid but answers different questions.",
            },
            {
                "id": "ml_3_m3",
                "name": "Distance Metric Neglect",
                "trigger_keywords": ["metric doesn't matter", "euclidean always", "scale ignored"],
                "explanation": "The student overlooks how scaling and chosen distance metric shape cluster structure.",
                "micro_lesson": "City travel time changes dramatically depending on whether you measure straight-line distance or road distance.",
            },
        ],
    },
    "ml_4": {
        "id": "ml_4",
        "title": "Model Evaluation",
        "prereqs": ["ml_2", "ml_3"],
        "bloom_level": 3,
        "domain": "Machine Learning",
        "position": {"x": 520, "y": 80},
        "fallback": {
            "question": "A classifier gets 98% accuracy on a dataset with 98% negatives and 2% positives. What is the best next step to evaluate real quality?",
            "options": [
                "Inspect precision, recall, F1, and confusion matrix for the positive class",
                "Stop evaluation because accuracy above 95% proves robustness",
                "Increase training epochs and report only training accuracy",
                "Shuffle labels to test if the model still gets high accuracy",
            ],
            "answer": "Inspect precision, recall, F1, and confusion matrix for the positive class",
            "explanation": "In imbalanced classification, accuracy can mask failure on the minority class. Precision and recall reveal false positive and false negative tradeoffs directly. A confusion matrix grounds metric interpretation with raw error counts.",
        },
        "misconceptions": [
            {
                "id": "ml_4_m1",
                "name": "Accuracy-Sufficiency Fallacy",
                "trigger_keywords": ["accuracy enough", "high accuracy done", "no need recall"],
                "explanation": "The student over-relies on accuracy and misses class imbalance and cost-sensitive errors.",
                "micro_lesson": "A smoke alarm that never rings is accurate most days but useless during a fire.",
            },
            {
                "id": "ml_4_m2",
                "name": "Test Set Tuning Leakage",
                "trigger_keywords": ["tune on test", "iterate on test score", "reuse test"],
                "explanation": "The student updates model choices repeatedly based on test performance, contaminating final evaluation.",
                "micro_lesson": "Using the final exam repeatedly as practice destroys its value as an unbiased measure.",
            },
            {
                "id": "ml_4_m3",
                "name": "Single-Split Certainty Bias",
                "trigger_keywords": ["one split enough", "no variance concern", "cross-validation unnecessary"],
                "explanation": "The student assumes one train-test split is stable and representative across all data distributions.",
                "micro_lesson": "Judging a movie by one random scene can miss the full story.",
            },
        ],
    },
    "ml_5": {
        "id": "ml_5",
        "title": "Neural Networks",
        "prereqs": ["ml_2"],
        "bloom_level": 4,
        "domain": "Machine Learning",
        "position": {"x": 520, "y": 320},
        "fallback": {
            "question": "Why are non-linear activation functions essential in multi-layer neural networks?",
            "options": [
                "Without non-linearity, stacked layers collapse to a single linear transformation",
                "They mainly reduce model size so training is always faster",
                "They guarantee zero overfitting regardless of dataset size",
                "They remove the need for gradient-based optimization",
            ],
            "answer": "Without non-linearity, stacked layers collapse to a single linear transformation",
            "explanation": "Composing linear layers without activation still yields a linear map, limiting representational power. Non-linear activations allow networks to learn complex decision boundaries. This is the core reason depth becomes useful in practice.",
        },
        "misconceptions": [
            {
                "id": "ml_5_m1",
                "name": "Depth-Power Fallacy",
                "trigger_keywords": ["more layers always better", "depth guarantees", "deeper equals smarter"],
                "explanation": "The student assumes adding depth automatically improves performance regardless of architecture, data, or regularization.",
                "micro_lesson": "Adding more gears to a bike does not help if the chain is broken.",
            },
            {
                "id": "ml_5_m2",
                "name": "Activation Optionality Myth",
                "trigger_keywords": ["activation optional", "linear enough", "relu unnecessary"],
                "explanation": "The student believes activations are cosmetic and not central to expressive capacity.",
                "micro_lesson": "A multi-stop elevator that only moves in one straight line still reaches only linearly reachable floors.",
            },
            {
                "id": "ml_5_m3",
                "name": "Backprop Black-Box Misread",
                "trigger_keywords": ["magic gradients", "weights update themselves", "no chain rule"],
                "explanation": "The student treats backprop as a black box and misses that gradients propagate via the chain rule.",
                "micro_lesson": "Tracing a water leak backward through connected pipes is how you find the source pressure drop.",
            },
        ],
    },
    "ml_6": {
        "id": "ml_6",
        "title": "Overfitting & Regularization",
        "prereqs": ["ml_4"],
        "bloom_level": 3,
        "domain": "Machine Learning",
        "position": {"x": 760, "y": 80},
        "fallback": {
            "question": "Your model has near-perfect training accuracy but poor validation performance. Which intervention most directly targets this issue?",
            "options": [
                "Add regularization such as dropout or weight decay and monitor validation loss",
                "Increase model capacity further to memorize more examples",
                "Remove the validation set and evaluate only on training data",
                "Train longer until training loss becomes exactly zero",
            ],
            "answer": "Add regularization such as dropout or weight decay and monitor validation loss",
            "explanation": "The described pattern is classic overfitting: the model fits training noise rather than general signal. Regularization limits memorization pressure and improves out-of-sample generalization. Validation metrics should guide stopping and model selection.",
        },
        "misconceptions": [
            {
                "id": "ml_6_m1",
                "name": "Training-Score Myopia",
                "trigger_keywords": ["train accuracy only", "validation unnecessary", "zero loss target"],
                "explanation": "The student uses training performance as the sole target and ignores generalization evidence.",
                "micro_lesson": "A student who only re-reads solved homework can still fail unseen exam questions.",
            },
            {
                "id": "ml_6_m2",
                "name": "Regularization-Reduces-Learning Myth",
                "trigger_keywords": ["regularization bad", "dropout harms always", "weight decay useless"],
                "explanation": "The student sees regularization as pure underfitting risk instead of a bias-variance control mechanism.",
                "micro_lesson": "Adding lane markers can slightly restrict motion but prevents drifting off the road.",
            },
            {
                "id": "ml_6_m3",
                "name": "Data Quantity Neglect",
                "trigger_keywords": ["more data not helpful", "architecture alone", "ignore augmentation"],
                "explanation": "The student overlooks that more representative data or augmentation can reduce overfitting pressure.",
                "micro_lesson": "Practicing only three piano songs creates brittle skill compared with varied repertoire practice.",
            },
        ],
    },
    "ml_7": {
        "id": "ml_7",
        "title": "Gradient Descent",
        "prereqs": ["ml_5"],
        "bloom_level": 4,
        "domain": "Machine Learning",
        "position": {"x": 760, "y": 320},
        "fallback": {
            "question": "In gradient descent, why do we update parameters using w = w - learning_rate * gradient?",
            "options": [
                "Because the gradient points to steepest increase, subtracting moves toward local decrease",
                "Because gradient is always negative so subtraction increases loss slowly",
                "Because larger gradients indicate lower error and should be amplified",
                "Because subtraction guarantees reaching the global minimum in finite steps",
            ],
            "answer": "Because the gradient points to steepest increase, subtracting moves toward local decrease",
            "explanation": "The gradient indicates the direction of maximum local increase in loss. Subtracting it moves parameters downhill. Learning rate scales step size and must be tuned for stable convergence.",
        },
        "misconceptions": [
            {
                "id": "ml_7_m1",
                "name": "Gradient Direction Confusion",
                "trigger_keywords": ["follow gradient up", "add gradient", "gradient is descent direction"],
                "explanation": "The student confuses ascent and descent directions and updates parameters with the wrong sign.",
                "micro_lesson": "A compass points north; to go south you intentionally walk the opposite way.",
            },
            {
                "id": "ml_7_m2",
                "name": "Learning-Rate Extremes Bias",
                "trigger_keywords": ["bigger lr always faster", "tiny lr always safer", "no tuning needed"],
                "explanation": "The student assumes learning rate has monotonic benefits and ignores divergence or stagnation effects.",
                "micro_lesson": "Driving too fast overshoots exits; driving too slow makes you miss the deadline.",
            },
            {
                "id": "ml_7_m3",
                "name": "Convexity Guarantee Assumption",
                "trigger_keywords": ["always global minimum", "guaranteed optimum", "non-convex ignored"],
                "explanation": "The student extrapolates convex optimization guarantees to deep non-convex landscapes.",
                "micro_lesson": "Hiking in a mountain range can land you in a local valley, not necessarily the deepest basin.",
            },
        ],
    },
    "ml_8": {
        "id": "ml_8",
        "title": "CNNs",
        "prereqs": ["ml_5"],
        "bloom_level": 5,
        "domain": "Machine Learning",
        "position": {"x": 1000, "y": 200},
        "fallback": {
            "question": "What is the primary benefit of parameter sharing in convolutional layers?",
            "options": [
                "It detects similar local patterns across positions with far fewer parameters",
                "It guarantees translation invariance without pooling or augmentation",
                "It removes the need for non-linear activations in vision tasks",
                "It makes fully connected layers unnecessary in all architectures",
            ],
            "answer": "It detects similar local patterns across positions with far fewer parameters",
            "explanation": "Convolution reuses the same filter across spatial locations, which both lowers parameter count and captures repeated motifs. This supports efficient learning of edges, textures, and higher-level patterns. Pooling and data augmentation still matter for stronger invariance.",
        },
        "misconceptions": [
            {
                "id": "ml_8_m1",
                "name": "Filter-as-Pixel Myth",
                "trigger_keywords": ["one filter per pixel", "no sharing", "unique kernel each location"],
                "explanation": "The student thinks each image location needs separate weights, missing the key efficiency idea of convolution.",
                "micro_lesson": "Using one stencil repeatedly across a wall is faster than carving a new stencil for every tile.",
            },
            {
                "id": "ml_8_m2",
                "name": "Pooling-Replacement Confusion",
                "trigger_keywords": ["pooling unnecessary", "stride equals pooling always", "no downsampling effect"],
                "explanation": "The student conflates striding and pooling roles and misses their impact on receptive fields and invariance.",
                "micro_lesson": "Zooming out and averaging nearby details changes what patterns are easiest to detect.",
            },
            {
                "id": "ml_8_m3",
                "name": "Depth-Only Performance Belief",
                "trigger_keywords": ["deeper cnn always better", "ignore data quality", "architecture only"],
                "explanation": "The student assumes depth dominates all other factors, ignoring dataset quality and regularization.",
                "micro_lesson": "A taller microscope stand does not improve image quality if the lens is dirty.",
            },
        ],
    },
    "ml_9": {
        "id": "ml_9",
        "title": "Transformers & Attention",
        "prereqs": ["ml_8"],
        "bloom_level": 5,
        "domain": "Machine Learning",
        "position": {"x": 1240, "y": 80},
        "fallback": {
            "question": "In self-attention, what role do query, key, and value vectors play?",
            "options": [
                "Queries score relevance against keys, then weighted sums of values form contextual representations",
                "Queries and keys are identical copies used only for positional encoding",
                "Values generate attention weights while queries store token positions",
                "Keys are optional because softmax can compare values directly",
            ],
            "answer": "Queries score relevance against keys, then weighted sums of values form contextual representations",
            "explanation": "Attention weights are computed from query-key interactions to estimate token relevance. Those weights are applied to value vectors to build context-aware outputs. This mechanism enables dynamic, content-dependent information routing.",
        },
        "misconceptions": [
            {
                "id": "ml_9_m1",
                "name": "Attention-Lookup Misconception",
                "trigger_keywords": ["simple lookup", "fixed table", "no weighting"],
                "explanation": "The student treats attention as static lookup rather than dynamic weighted composition of context.",
                "micro_lesson": "A panel discussion response combines multiple speakers with different emphasis, not one fixed quote.",
            },
            {
                "id": "ml_9_m2",
                "name": "Positional Encoding Redundancy Belief",
                "trigger_keywords": ["order irrelevant", "position not needed", "tokens independent"],
                "explanation": "The student assumes token order is naturally preserved without explicit position signals.",
                "micro_lesson": "The words 'dog bites man' and 'man bites dog' have different meaning because order matters.",
            },
            {
                "id": "ml_9_m3",
                "name": "Quadratic Cost Blind Spot",
                "trigger_keywords": ["long context free", "no scaling issue", "attention constant cost"],
                "explanation": "The student misses that full self-attention scales quadratically with sequence length.",
                "micro_lesson": "If everyone in a room talks to everyone else, conversation links grow much faster than headcount.",
            },
        ],
    },
    "ml_10": {
        "id": "ml_10",
        "title": "LLMs & Prompt Engineering",
        "prereqs": ["ml_9"],
        "bloom_level": 6,
        "domain": "Machine Learning",
        "position": {"x": 1240, "y": 320},
        "fallback": {
            "question": "Which prompt design choice most reliably improves factual consistency for a multi-step technical answer?",
            "options": [
                "Specify role, constraints, required output schema, and ask for stepwise reasoning grounded in provided context",
                "Use only broad motivational language so the model feels creative freedom",
                "Ask for the longest possible answer to increase confidence of correctness",
                "Avoid giving context because the model already knows everything needed",
            ],
            "answer": "Specify role, constraints, required output schema, and ask for stepwise reasoning grounded in provided context",
            "explanation": "High-quality prompts reduce ambiguity by defining task boundaries and output structure. Grounding with explicit context lowers hallucination risk. Clear constraints produce more reliable and auditable responses.",
        },
        "misconceptions": [
            {
                "id": "ml_10_m1",
                "name": "Prompt-Length Equals Quality",
                "trigger_keywords": ["longer prompt always better", "more words best", "verbosity improves truth"],
                "explanation": "The student confuses verbosity with instruction quality and ignores structure, constraints, and relevance.",
                "micro_lesson": "A precise map with clear landmarks beats a long travel story when you need directions.",
            },
            {
                "id": "ml_10_m2",
                "name": "Model-Omniscience Assumption",
                "trigger_keywords": ["knows everything", "no context needed", "always factual"],
                "explanation": "The student assumes the model has perfect, current, and domain-complete knowledge without grounding.",
                "micro_lesson": "Even a brilliant consultant gives better advice when you share your exact business numbers.",
            },
            {
                "id": "ml_10_m3",
                "name": "No-Verification Workflow",
                "trigger_keywords": ["trust first output", "no checks", "skip validation"],
                "explanation": "The student omits verification steps and treats generated output as automatically correct.",
                "micro_lesson": "Pilots still run checklists even with autopilot engaged.",
            },
        ],
    },
}


def get_node(node_id: str) -> dict[str, Any]:
    """Return one node by id and raise KeyError if the node does not exist."""
    if node_id not in KNOWLEDGE_GRAPH:
        raise KeyError(f"Node not found: {node_id}")
    return KNOWLEDGE_GRAPH[node_id]


def get_all_nodes() -> list[dict[str, Any]]:
    """Return all nodes in insertion order."""
    return list(KNOWLEDGE_GRAPH.values())


async def get_node_from_dynamic(session_id: str, node_id: str, db: Any) -> dict[str, Any] | None:
    """Return a node from the most recent dynamic graph for the session, if present."""
    doc = await db.dynamic_graphs.find_one({"session_id": session_id}, sort=[("generated_at", -1)])
    if not doc:
        return None

    nodes = doc.get("nodes", {})
    if isinstance(nodes, list):
        nodes = {
            node["id"]: node
            for node in nodes
            if isinstance(node, dict) and isinstance(node.get("id"), str)
        }
    if not isinstance(nodes, dict):
        return None

    node = nodes.get(node_id)
    return node if isinstance(node, dict) else None


def get_prereqs_met(node_id: str, mastered_nodes: list[str]) -> bool:
    """Return True when all prerequisites for node_id are contained in mastered_nodes."""
    node = get_node(node_id)
    prereqs: list[str] = node["prereqs"]
    mastered_set = set(mastered_nodes)
    return all(prereq in mastered_set for prereq in prereqs)


def compute_graph_states(mastery_map: dict[str, str]) -> dict[str, str]:
    """
    Compute visual graph states for each node.

    Rules:
      mastered -> node is mastered
      in_progress -> node not mastered and all prereqs mastered (or no prereqs)
      locked -> prerequisites are not yet mastered
    """
    states: dict[str, str] = {}
    mastered_nodes = [node_id for node_id, state in mastery_map.items() if state == "mastered"]

    for node_id, node in KNOWLEDGE_GRAPH.items():
        if mastery_map.get(node_id) == "mastered":
            states[node_id] = "mastered"
            continue
        prereqs: list[str] = node["prereqs"]
        if not prereqs or get_prereqs_met(node_id, mastered_nodes):
            states[node_id] = "in_progress"
        else:
            states[node_id] = "locked"

    return states
