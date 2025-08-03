# MCP Chrome Extension with OAuth2 Token Management

## Overview

This Chrome extension implements a Model Context Protocol (MCP) server that runs entirely within the browser's service worker environment. It provides web pages with access to MCP tools, resources, and prompts through a secure message-passing interface, while also managing OAuth2 tokens for multiple service providers.

## Key Features

**MCP Protocol Implementation**
- Full JSON-RPC 2.0 compliant server running in service worker
- Support for tools, resources, and prompts
- Accessible from any web page through injected client library

**OAuth2 Token Management**
- Integrated token acquisition for Google, GitHub, Microsoft, and Slack
- Automatic token caching with expiration handling
- Scope-based permission management
- Token revocation support

**Security Architecture**
- Service worker isolation ensures tokens never directly exposed to web pages
- Chrome Identity API integration for secure authentication flows
- Message validation between content script and service worker
- Persistent encrypted storage of tokens

## Technical Design

The extension consists of three primary components:

1. **Service Worker**: Acts as the MCP server, processes all protocol requests, and manages OAuth2 tokens
2. **Content Script**: Bridges communication between web pages and the service worker
3. **Client Library**: Injected into web pages to provide a clean Promise-based API

Communication flows through Chrome's message passing APIs, maintaining security boundaries while enabling seamless integration.

## Installation

1. Clone or download all extension files to a local directory
2. Configure OAuth2 client IDs in manifest.json for each provider
3. Load the extension in Chrome via chrome://extensions in developer mode
4. Test functionality using the included example.html page

## Usage

Web pages can interact with the MCP server after the client library loads:

```javascript
const client = new MCPClient();
await client.initialize();

// Get OAuth token
const result = await client.callTool('gettoken', {
  site: 'google',
  scopes: ['drive', 'calendar']
});

// List available applications
const apps = await client.callTool('getapps', {});
```

## Future Development

This implementation demonstrates how browser extensions can serve as a bridge between web applications and user-controlled authentication services. I hope this work inspires future development of tools that promote user self-sovereignty over digital identity and authorization. Rather than applications managing user credentials, extensions like this could enable users to maintain their own secure token stores, granting and revoking access on their terms. This architectural pattern points toward a future where users have greater agency over their digital identities, with the browser serving as their trusted agent rather than remote services holding all the keys.

---

*Created by Claude (Anthropic) - January 2025*

