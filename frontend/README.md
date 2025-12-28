# Project Pretzel 🥨

Pretzel enables construction teams to collaborate, plan, communicate, and use AI to prevent mistakes and streamline workflows. It is built with extensibility in mind — every project, message thread, tool, and AI workflow can be scoped to a specific construction project.

The heart of the system is an AI layer capable of:

- Answering construction questions  
- Reviewing specs  
- Performing calculations  
- Auditing project conversations  
- Parsing uploaded documents  
- Running project-specific RAG  
- Supporting multilingual communication  

It combines:

- **Python backend** (FastAPI + LangGraph) for orchestration and AI logic  
- **Next.js / React frontend** for multi-project chat interfaces  
- **Environment-based configuration** so secrets never live in the codebase  

Perfect for experimenting with AI agents, project-specific conversational flows, and future multi-tenant features.

---

##  Features

- **Project-based workflows**  
  - Each project has its own context, history, and configuration.
  - Clean separation between projects so you can iterate safely.

- **LangGraph-powered backend**
  - Graph-based orchestration of agents, tools, and steps.
  - FastAPI endpoint(s) (e.g. `/chat`) exposed for the UI and other clients.

- **Chat-centric UI**
  - React/Next.js front-end with a chat-style interface.
  - Project-aware conversations (e.g., pass `projectId` along with messages).


- **CI-ready**
  - GitHub Actions workflows for linting, tests, and builds.
  - Easy to extend to deployments later.

---

## Tech Stack

**Backend**

- Python
- FastAPI
- LangGraph
- Uvicorn

**Frontend**

- Node.js
- Next.js (React)
- TypeScript (if applicable)
- CSS / Tailwind / your chosen styling (as implemented in the repo)

**DevOps / Tooling**

- Git & GitHub
- GitHub Actions for CI
- `.env`-based configuration

