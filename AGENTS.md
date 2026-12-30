# AI Agent Start Guide

## Critical: Language and style

In chat, use the language the user writes in.
Do this even when the rules, code, and tool output are in English.

Write everything else in English only, even when the chat is in another language.
This includes code, comments, docs, commit messages, pull requests, issues,
and all other text for files or outside services.
Keep this text in English when you show it in chat.

Everything you write must be simple, short, and direct.

- Simple: Use common words and short sentences. Keep exact technical terms.
- Short: Write the shortest text that still gives the reader the facts and reasons they need.
- Direct: In chat, give the answer first. Do not answer follow-up questions the user has not asked.
  Unless asked, skip greetings, praise, and how you got the result.
  Do not repeat facts unless the reader needs them again.

## Prototype mode

The project is a prototype. Do not write tests unless the user asks for them in the task.

## Mandatory Rules (external)

Read these files fully and follow them.

- `~/.agents/rules/general.md`
- `~/.agents/rules/code.md`
- `~/.agents/rules/typescript.md`

## Project Reading (context)

Read these before the first task; do not answer until you have.

- `README.md`
- `docs/domain.md`
- `docs/architecture-common.md`: the same in several apps, so write nothing about taskwe there
- `docs/architecture-taskwe.md`
- `docs/rejected.md`: ideas the user decided against, each with its reason. Do not propose one again unless its
  reason no longer holds.

All docs, including `README.md`, are still in development. They are not the source of truth:
do not cite them as a settled decision. Question them like any other proposal.
Never argue "the docs already decided this". A design question is decided by the user, not by what the docs say
today. Docs are open to edit: when a decision changes, change the docs to match.
