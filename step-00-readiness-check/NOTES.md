# Step 00 notes

Live URL: none, this step deploys nothing.

## What this step is

A readiness self-check for the seven skills every later step assumes: Git and
GitHub, the terminal, reading TypeScript, HTTP and JSON, SQL basics, keeping
secrets safe, and working with Claude in a Claude project.

## How to run it

```bash
cd step-00-readiness-check
npm test        # 17 unit tests over the pure check functions
npm run check   # runs the seven checks against this machine and exits non-zero if one fails
```

`npm run check` looks for a `.env` file with secrets in the repository, checks
that Node is version 24 or later, and confirms that a `.claude` project folder
exists. Set `READINESS_SAMPLE` to see the secret redactor work on your own
string.

## What I learned

The seven checks are mostly about habits rather than syntax: reading a diff
before accepting it, predicting what a function does before running it, and
keeping secrets out of the repository.

## What was hard

Deciding which parts of each check can be automated at all. A readiness check
for "can you explain this code" cannot be fully automated, so the script checks
the mechanical part and the README keeps the human part.

## What I will learn next

How a remote MCP server is put together, and why the protocol is stateless.
