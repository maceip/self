// MCP Client Library for web pages
window.MCPClient = class MCPClient {
  constructor() {
    this.requestId = 0;
    this.pendingRequests = new Map();
    this.connected = false;
    this.init();
  }

  init() {
    // Inject a script to establish communication
    window.addEventListener('message', (event) => {
      if (event.data.type === 'MCP_RESPONSE') {
        const { id, response } = event.data;
        const pending = this.pendingRequests.get(id);
        if (pending) {
          pending.resolve(response);
          this.pendingRequests.delete(id);
        }
      }
    });

    // Signal content script we're ready
    window.postMessage({ type: 'MCP_CLIENT_READY' }, '*');
    this.connected = true;
  }

  async request(method, params = {}) {
    if (!this.connected) {
      throw new Error('MCP Client not connected');
    }

    const id = ++this.requestId;
    
    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject });
      
      window.postMessage({
        type: 'MCP_REQUEST',
        payload: {
          jsonrpc: '2.0',
          method,
          params,
          id
        }
      }, '*');

      // Timeout after 10 seconds
      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error('Request timeout'));
        }
      }, 10000);
    });
  }

  async initialize() {
    return this.request('initialize', {
      clientInfo: {
        name: 'Web Page MCP Client',
        version: '1.0.0'
      }
    });
  }

  async listTools() {
    return this.request('tools/list');
  }

  async callTool(name, args = {}) {
    return this.request('tools/call', {
      name,
      arguments: args
    });
  }

  async listResources() {
    return this.request('resources/list');
  }

  async readResource(uri) {
    return this.request('resources/read', { uri });
  }

  async listPrompts() {
    return this.request('prompts/list');
  }

  async getPrompt(name, args = {}) {
    return this.request('prompts/get', {
      name,
      arguments: args
    });
  }
};
