# Skill evaluation journal: implementation handoff

Status: proposed implementation plan.

## Purpose

Create a private GitHub repository that records which public agent skills help the owner with work and personal projects. The repository is an evaluation journal and reference library. It does not install, activate, or distribute skills.

Future sessions must be able to find a skill, understand the evidence, and decide whether to use it for a new task. The journal must work on any laptop with a repository checkout and a Markdown reader.

## Confirmed requirements

- Record evaluations of public skills from multiple upstream projects.
- Reduce the broad inventory through several review rounds. The expected shortlist is 100 to 200 skills. This is a review target, not an installation target.
- Evaluate skills against actual work and personal project needs.
- Preserve trial history, including failures and rejected candidates.
- Use Cisco Skill Scanner as part of the review process.
- Keep notes separate from the skills used by coding agents.
- Support a handoff between sessions and laptops.

## Scope and defaults

Use a private GitHub repository. Suggested name: `skill-evaluation-journal`. Confirm the repository name and owner before repository creation if the next session has no explicit choice from the user. This plan authorizes document preparation only. It does not authorize repository creation, publication, commits, pushes, or skill installation.

Use Markdown and relative links as the main interface. Use a small validation script only where it prevents broken records. Do not build a website, database, agent plugin, or installation manager for the first version.

Store public upstream links and original evaluation notes. Do not copy upstream skill bundles into this repository. A later trial can use a separate project or temporary checkout under the user's authorization.

## Repository structure

```text
README.md                         # Purpose, navigation, and evaluation procedure
AGENTS.md                         # Rules for sessions that maintain this journal
catalog.md                        # One row per candidate; links to skill records
criteria.md                       # Verdict rules and scoring anchors
skills/
  <owner>--<repo>--<skill-id>.md    # Stable candidate record
trials/
  YYYY-MM-DD--<skill-id>--<id>.md   # One immutable trial record
comparisons/
  <use-case>.md                    # Comparison of skills for the same task type
decisions/
  YYYY-MM-DD--<topic>.md           # Shortlist and review decisions
templates/
  skill.md
  trial.md
  comparison.md
scripts/
  validate.py                     # Optional, standard library only
```

Use stable identifiers. A display name is not an identifier. Include upstream owner, repository, and skill path so that identical names from different projects remain separate candidates. Preserve aliases when a project or skill changes its name.

## Candidate record

Each skill record must contain these fields:

| Field | Required content |
|---|---|
| Identity | Stable identifier, display name, upstream owner and repository |
| Source | Skill path, source URL, and full upstream commit SHA |
| Purpose | Task the skill is intended to improve |
| Relevance | Work, personal, or both; applicable task types |
| Dependencies | Scripts, assets, sibling skills, tools, services, or framework runtime |
| License | License reference and review status; unknown is a valid value |
| Screening | Cisco scan status and link to scan evidence |
| Evaluation | Current state, verdict, confidence, and last review date |
| Evidence | Relative links to trial and comparison records |
| Recommendation | When to use it, when to avoid it, and required adaptations |
| Next action | Specific missing evidence or next trial |

Record a changed upstream revision as a new review event. Keep earlier trial links. A verdict applies to the tested revision and context, not to every future version.

## Trial record

Each trial must identify the following:

- Skill identifier and exact upstream commit SHA.
- Date, evaluator, and task category.
- Task brief and measurable acceptance criteria written before the trial.
- Project alias and relevant technical context. Avoid absolute laptop paths.
- Agent, agent version, model identifier, and relevant settings.
- Other active skills, plugins, repository instructions, and tools.
- Baseline: the same task without the candidate, or a clearly stated reason that no baseline exists.
- Trial method, including task order and any reset between attempts.
- Result against each acceptance criterion.
- Human corrections, additional instructions, and resulting rework.
- Elapsed time, token use, and cost when measured. Use `not measured` when unavailable.
- Failures, unexpected actions, and instruction conflicts.
- Evidence links, conclusion, and limits of the conclusion.

Do not change an old result to match a new conclusion. Add a correction note or a new trial. Distinguish measured facts from evaluator judgment.

## Comparison method

Compare skills within a use case. Do not use a single score to rank unrelated tasks such as frontend design and database migration.

For an initial screen, compare one candidate against the existing workflow. Use an equivalent task and the same agent, model, settings, and acceptance criteria where practical. Record any difference that cannot be controlled.

For finalists, repeat on at least two representative tasks. Include an existing codebase task when the intended use includes existing projects. If the same task is repeated, record possible learning or context carryover. Alternate trial order where practical.

When both the model and client differ, label the result as a comparison of complete setups. Do not attribute the difference to the skill alone.

Record correctness, human rework, instruction fit, dependencies, and operational effort separately. Record speed and cost only when measured. Avoid unsupported precision and claims of statistical significance from a small trial set.

## Review states and verdicts

Use separate fields for process state and adoption verdict.

| Process state | Meaning |
|---|---|
| Discovered | Link recorded; no review completed |
| Screened | Purpose, dependencies, license, and scan status recorded |
| Trialed | At least one trial exists |
| Compared | Relevant baseline or alternative comparison exists |
| Needs review | Revision, dependency, or new evidence requires another review |

| Verdict | Meaning |
|---|---|
| Keep | Useful in a stated context; evidence and limitations recorded |
| Retest | Promising or uncertain; a specific next trial is recorded |
| Reject | Poor fit, redundant, harmful, or too costly; reason recorded |
| Unassessed | No adoption conclusion yet |

Use low, medium, or high confidence with a short explanation. A failed scan is a screening finding, not proof of malicious intent. A clean scan is not proof of safety.

## Cisco Skill Scanner evidence

Scan the complete candidate bundle, including referenced scripts and assets, in a separate checkout before an execution trial. Scanning does not require activating the skill.

Record the scanner version, command, policy, analyzers, date, source commit SHA, findings, and disposition of each relevant finding. If an LLM analyzer is used, record its provider and model. Check its data handling before submitting private content.

Link to a sanitized report or store a sanitized text summary with the trial. Do not commit credentials or private source files. Record `not scanned` or `blocked` if scanning cannot be completed. Rescan changed upstream content before another execution trial.

The implementation must document how to run the scanner. It must not install or run it automatically as a side effect of opening or validating the journal.

## Work and personal project privacy

Keep the journal private by default. A private personal repository does not establish permission to store employer material.

Use project aliases, sanitized task descriptions, and outcome summaries. Keep employer source, customer data, credentials, and restricted transcripts outside the repository. Record a missing evidence link explicitly if the evidence cannot be shared between laptops.

## Catalog and retrieval

The catalog must show identifier, use case, verdict, confidence, last review date, and next action. Link each row to its candidate record.

The README must explain how to answer these questions:

1. Which evaluated skills fit this task?
2. What improved compared with the baseline?
3. What failed or required human correction?
4. Which agent and model produced this evidence?
5. Is the tested revision still the revision under consideration?

Use comparison documents to summarize repeated use cases. Link every recommendation to trial evidence. Keep rejected candidates searchable so later sessions do not repeat the same review without a reason.

## Initial inventory and limitations

The prior inventory reported 1,647 selected source files and 1,641 distinct file contents across 20 projects. These are discovery counts, not verified counts of useful or portable skills. Exact content deduplication does not remove equivalent workflows. Some frameworks generate skills during installation.

At the time of this plan, supporting files were stored at `/tmp/agent-skills-inventory.md` and `/tmp/agent-skills-inventory.json`. These paths are temporary and laptop-specific. The next session must check whether they still exist. If available, extract source identifiers, paths, and commit SHAs into a durable discovery record. If unavailable, rebuild the inventory. Do not make these paths a dependency of the journal.

GitHub stars can help discover candidates. They must not determine evaluation verdicts. Recheck upstream status and links before importing candidates.

Do not create 1,647 empty candidate documents. Start with a discovery list, then create records for candidates selected for screening.

## Implementation sequence

1. Read this plan and the user's current repository instructions. Check authorization for the target repository and location.
2. Create the Markdown structure and templates. Write criteria and maintenance instructions before importing candidates.
3. Define the first work and personal task categories with the user. Use the existing project context where it supplies the answer.
4. Import source metadata into a discovery list. Select an initial batch of about 10 candidates with different use cases or competing approaches.
5. Create candidate records with `Unassessed` verdicts. Do not invent scan results, task outcomes, or confidence claims.
6. Document the scanner procedure and trial procedure. Add a clearly marked fictional example only if needed to explain the templates.
7. Add minimal validation for required fields, identifiers, links, and commit SHA format. A basic validation command must work offline without third-party packages.
8. Prepare the repository for review. Propose a commit split and wait for the user's go before committing or pushing.

Actual skill trials are a later phase. The initial implementation must not claim to have benchmarked any skill merely because its record exists.

## Acceptance criteria

- A fresh checkout on another laptop is readable without an application service.
- All internal links use relative paths.
- No agent scans this repository as an installed skill directory by default.
- The repository contains notes, metadata, templates, and optional validation code; no upstream skill bundles.
- Candidate identity includes the source repository and skill path.
- Every trial pins the evaluated upstream commit and identifies its agent and model.
- Missing measurements and evidence are explicit.
- Review states and verdicts are separate.
- Recommendations link to evidence and state their applicable context.
- Cisco scanning is part of the documented review procedure.
- Existing records survive revision changes and rejected candidates remain searchable.
- No skill is installed, no benchmark result is fabricated, and no repository is published as part of scaffolding.

## Decisions for the implementation session

Resolve these from available context, then ask only for missing choices:

- GitHub owner and repository name.
- Local checkout location.
- First work and personal use cases.
- Permitted location for any restricted work evidence.
- Which target agent setups should be tested first.

These choices do not prevent preparation of templates and the evaluation procedure.
