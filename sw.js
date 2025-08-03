// OAuth2 Token Manager
class OAuth2Manager {
  constructor() {
    this.tokenCache = new Map();
    this.appConfigs = new Map();
    this.initializeApps();
  }

  initializeApps() {
    // Configure OAuth2 apps
    this.appConfigs.set('google', {
      name: 'Google',
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      revokeUrl: 'https://oauth2.googleapis.com/revoke',
      clientId: 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com',
      scopes: {
        'email': 'https://www.googleapis.com/auth/userinfo.email',
        'profile': 'https://www.googleapis.com/auth/userinfo.profile',
        'drive': 'https://www.googleapis.com/auth/drive',
        'calendar': 'https://www.googleapis.com/auth/calendar',
        'gmail': 'https://www.googleapis.com/auth/gmail.readonly',
        'sheets': 'https://www.googleapis.com/auth/spreadsheets',
        'youtube': 'https://www.googleapis.com/auth/youtube.readonly'
      }
    });

    this.appConfigs.set('github', {
      name: 'GitHub',
      authUrl: 'https://github.com/login/oauth/authorize',
      tokenUrl: 'https://github.com/login/oauth/access_token',
      clientId: 'YOUR_GITHUB_CLIENT_ID',
      scopes: {
        'repo': 'repo',
        'user': 'user',
        'gist': 'gist',
        'notifications': 'notifications',
        'admin:org': 'admin:org',
        'workflow': 'workflow'
      }
    });

    this.appConfigs.set('microsoft', {
      name: 'Microsoft',
      authUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
      tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
      clientId: 'YOUR_MICROSOFT_CLIENT_ID',
      scopes: {
        'email': 'email',
        'profile': 'profile',
        'files': 'Files.Read.All',
        'mail': 'Mail.Read',
        'calendar': 'Calendars.Read',
        'contacts': 'Contacts.Read',
        'onedrive': 'OneDrive.ReadWrite'
      }
    });

    this.appConfigs.set('slack', {
      name: 'Slack',
      authUrl: 'https://slack.com/oauth/v2/authorize',
      tokenUrl: 'https://slack.com/api/oauth.v2.access',
      clientId: 'YOUR_SLACK_CLIENT_ID',
      scopes: {
        'channels:read': 'channels:read',
        'chat:write': 'chat:write',
        'files:read': 'files:read',
        'users:read': 'users:read',
        'team:read': 'team:read'
      }
    });

    // Load cached tokens from storage
    this.loadCachedTokens();
  }

  async loadCachedTokens() {
    try {
      const result = await chrome.storage.local.get('oauth_tokens');
      if (result.oauth_tokens) {
        Object.entries(result.oauth_tokens).forEach(([key, value]) => {
          this.tokenCache.set(key, value);
        });
      }
    } catch (error) {
      console.error('Failed to load cached tokens:', error);
    }
  }

  async saveTokenCache() {
    const tokens = {};
    this.tokenCache.forEach((value, key) => {
      tokens[key] = value;
    });
    await chrome.storage.local.set({ oauth_tokens: tokens });
  }

  getCacheKey(site, scopes) {
    return `${site}:${scopes.sort().join(',')}`;
  }

  async getToken(site, scopes) {
    const cacheKey = this.getCacheKey(site, scopes);
    
    // Check cache first
    const cached = this.tokenCache.get(cacheKey);
    if (cached && cached.expires_at > Date.now()) {
      return cached.access_token;
    }

    // Get app config
    const appConfig = this.appConfigs.get(site);
    if (!appConfig) {
      throw new Error(`Unknown OAuth2 provider: ${site}`);
    }

    // Map scope names to actual scope strings
    const scopeStrings = scopes.map(scope => appConfig.scopes[scope] || scope);

    try {
      let token;
      
      if (site === 'google') {
        // Use Chrome Identity API for Google
        token = await this.getGoogleToken(scopeStrings);
      } else {
        // Use launchWebAuthFlow for other providers
        token = await this.getOAuthToken(appConfig, scopeStrings);
      }

      // Cache the token
      const tokenData = {
        access_token: token,
        expires_at: Date.now() + (3600 * 1000), // 1 hour default
        site,
        scopes
      };
      
      this.tokenCache.set(cacheKey, tokenData);
      await this.saveTokenCache();
      
      return token;
    } catch (error) {
      throw new Error(`Failed to get token for ${site}: ${error.message}`);
    }
  }

  async getGoogleToken(scopes) {
    return new Promise((resolve, reject) => {
      chrome.identity.getAuthToken({ 
        interactive: true,
        scopes: scopes
      }, (token) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(token);
        }
      });
    });
  }

  async getOAuthToken(appConfig, scopes) {
    const redirectUrl = chrome.identity.getRedirectURL();
    const authParams = new URLSearchParams({
      client_id: appConfig.clientId,
      response_type: 'token',
      redirect_uri: redirectUrl,
      scope: scopes.join(' ')
    });

    const authUrl = `${appConfig.authUrl}?${authParams.toString()}`;

    return new Promise((resolve, reject) => {
      chrome.identity.launchWebAuthFlow({
        url: authUrl,
        interactive: true
      }, (redirectUrl) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }

        // Extract token from redirect URL
        const url = new URL(redirectUrl);
        const params = new URLSearchParams(url.hash.substring(1));
        const token = params.get('access_token');
        
        if (token) {
          resolve(token);
        } else {
          reject(new Error('No token in redirect URL'));
        }
      });
    });
  }

  getAvailableApps() {
    const apps = [];
    
    this.appConfigs.forEach((config, site) => {
      const tokens = [];
      
      // Check which scopes have valid tokens
      this.tokenCache.forEach((tokenData, cacheKey) => {
        if (cacheKey.startsWith(site + ':') && tokenData.expires_at > Date.now()) {
          tokens.push({
            scopes: tokenData.scopes,
            expires_at: tokenData.expires_at
          });
        }
      });

      apps.push({
        site,
        name: config.name,
        available_scopes: Object.keys(config.scopes),
        active_tokens: tokens,
        has_tokens: tokens.length > 0
      });
    });

    return apps;
  }

  async revokeToken(site, scopes) {
    const cacheKey = this.getCacheKey(site, scopes);
    const tokenData = this.tokenCache.get(cacheKey);
    
    if (tokenData) {
      // Remove from cache
      this.tokenCache.delete(cacheKey);
      await this.saveTokenCache();

      // Revoke with provider if possible
      if (site === 'google') {
        try {
          await chrome.identity.removeCachedAuthToken({
            token: tokenData.access_token
          });
        } catch (error) {
          console.error('Failed to revoke Google token:', error);
        }
      }
    }
  }
}

// MCP Server Implementation in Service Worker
class MCPServer {
  constructor() {
    this.tools = new Map();
    this.resources = new Map();
    this.prompts = new Map();
    this.oauth2Manager = new OAuth2Manager();
    this.initializeBuiltinTools();
  }

  initializeBuiltinTools() {
    // OAuth2 Tools
    this.registerTool({
      name: 'gettoken',
      description: 'Get OAuth2 token for specified site and scopes',
      inputSchema: {
        type: 'object',
        properties: {
          site: {
            type: 'string',
            enum: ['google', 'github', 'microsoft', 'slack'],
            description: 'OAuth2 provider site'
          },
          scopes: {
            type: 'array',
            items: { type: 'string' },
            description: 'List of permission scopes'
          }
        },
        required: ['site', 'scopes']
      },
      handler: async (params) => {
        try {
          const token = await this.oauth2Manager.getToken(params.site, params.scopes);
          return {
            success: true,
            token,
            site: params.site,
            scopes: params.scopes
          };
        } catch (error) {
          return {
            success: false,
            error: error.message
          };
        }
      }
    });

    this.registerTool({
      name: 'getapps',
      description: 'Get list of applications with available OAuth tokens',
      inputSchema: {
        type: 'object',
        properties: {}
      },
      handler: async (params) => {
        const apps = this.oauth2Manager.getAvailableApps();
        return {
          applications: apps,
          total: apps.length,
          with_tokens: apps.filter(a => a.has_tokens).length
        };
      }
    });

    this.registerTool({
      name: 'revoketoken',
      description: 'Revoke OAuth2 token for specified site and scopes',
      inputSchema: {
        type: 'object',
        properties: {
          site: {
            type: 'string',
            enum: ['google', 'github', 'microsoft', 'slack']
          },
          scopes: {
            type: 'array',
            items: { type: 'string' }
          }
        },
        required: ['site', 'scopes']
      },
      handler: async (params) => {
        try {
          await this.oauth2Manager.revokeToken(params.site, params.scopes);
          return {
            success: true,
            message: `Token revoked for ${params.site}`
          };
        } catch (error) {
          return {
            success: false,
            error: error.message
          };
        }
      }
    });

    // Keep existing tools
    this.registerTool({
      name: 'get_timestamp',
      description: 'Get current timestamp',
      inputSchema: {
        type: 'object',
        properties: {
          format: {
            type: 'string',
            enum: ['unix', 'iso', 'locale'],
            default: 'iso'
          }
        }
      },
      handler: async (params) => {
        const now = new Date();
        switch (params.format) {
          case 'unix':
            return { timestamp: Math.floor(now.getTime() / 1000) };
          case 'locale':
            return { timestamp: now.toLocaleString() };
          default:
            return { timestamp: now.toISOString() };
        }
      }
    });

    this.registerTool({
      name: 'calculate',
      description: 'Perform basic calculations',
      inputSchema: {
        type: 'object',
        properties: {
          expression: { type: 'string' },
          operation: {
            type: 'string',
            enum: ['add', 'subtract', 'multiply', 'divide']
          },
          a: { type: 'number' },
          b: { type: 'number' }
        }
      },
      handler: async (params) => {
        if (params.expression) {
          // Simple eval for demo - in production use a proper parser
          try {
            return { result: Function('"use strict"; return (' + params.expression + ')')() };
          } catch (e) {
            throw new Error('Invalid expression');
          }
        }
        
        const { operation, a, b } = params;
        let result;
        switch (operation) {
          case 'add': result = a + b; break;
          case 'subtract': result = a - b; break;
          case 'multiply': result = a * b; break;
          case 'divide': result = b !== 0 ? a / b : null; break;
        }
        return { result };
      }
    });

    // Register sample resource
    this.registerResource({
      uri: 'mcp://extension/config',
      name: 'Extension Configuration',
      mimeType: 'application/json',
      handler: async () => ({
        version: '1.0.0',
        capabilities: ['tools', 'resources', 'prompts'],
        timestamp: new Date().toISOString()
      })
    });

    // Register sample prompt
    this.registerPrompt({
      name: 'debug_info',
      description: 'Get debug information',
      arguments: [
        {
          name: 'verbose',
          description: 'Include detailed info',
          required: false
        }
      ],
      handler: async (args) => ({
        messages: [
          {
            role: 'user',
            content: `Debug info requested. Verbose: ${args.verbose || false}`
          },
          {
            role: 'assistant', 
            content: `System status: Active. Tools: ${this.tools.size}, Resources: ${this.resources.size}`
          }
        ]
      })
    });
  }

  registerTool(tool) {
    this.tools.set(tool.name, tool);
  }

  registerResource(resource) {
    this.resources.set(resource.uri, resource);
  }

  registerPrompt(prompt) {
    this.prompts.set(prompt.name, prompt);
  }

  async handleRequest(request) {
    const { method, params, id } = request;
    
    try {
      let result;
      
      switch (method) {
        case 'initialize':
          result = {
            protocolVersion: '2024-11-05',
            capabilities: {
              tools: {},
              resources: {},
              prompts: {}
            },
            serverInfo: {
              name: 'Chrome Extension MCP Server',
              version: '1.0.0'
            }
          };
          break;

        case 'tools/list':
          result = {
            tools: Array.from(this.tools.values()).map(t => ({
              name: t.name,
              description: t.description,
              inputSchema: t.inputSchema
            }))
          };
          break;

        case 'tools/call':
          const tool = this.tools.get(params.name);
          if (!tool) {
            throw new Error(`Tool not found: ${params.name}`);
          }
          const toolResult = await tool.handler(params.arguments || {});
          result = {
            content: [
              {
                type: 'text',
                text: JSON.stringify(toolResult, null, 2)
              }
            ]
          };
          break;

        case 'resources/list':
          result = {
            resources: Array.from(this.resources.values()).map(r => ({
              uri: r.uri,
              name: r.name,
              mimeType: r.mimeType
            }))
          };
          break;

        case 'resources/read':
          const resource = this.resources.get(params.uri);
          if (!resource) {
            throw new Error(`Resource not found: ${params.uri}`);
          }
          const content = await resource.handler();
          result = {
            contents: [
              {
                uri: params.uri,
                mimeType: resource.mimeType,
                text: JSON.stringify(content, null, 2)
              }
            ]
          };
          break;

        case 'prompts/list':
          result = {
            prompts: Array.from(this.prompts.values()).map(p => ({
              name: p.name,
              description: p.description,
              arguments: p.arguments
            }))
          };
          break;

        case 'prompts/get':
          const prompt = this.prompts.get(params.name);
          if (!prompt) {
            throw new Error(`Prompt not found: ${params.name}`);
          }
          result = await prompt.handler(params.arguments || {});
          break;

        default:
          throw new Error(`Unknown method: ${method}`);
      }

      return {
        jsonrpc: '2.0',
        id,
        result
      };
    } catch (error) {
      return {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32603,
          message: error.message
        }
      };
    }
  }
}

// Initialize MCP server
const mcpServer = new MCPServer();

// Listen for messages from content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'MCP_REQUEST') {
    mcpServer.handleRequest(request.payload).then(response => {
      sendResponse(response);
    });
    return true; // Keep channel open for async response
  }
});

// Handle connections from web pages via content script
chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'mcp-channel') {
    port.onMessage.addListener(async (msg) => {
      const response = await mcpServer.handleRequest(msg);
      port.postMessage(response);
    });
  }
});

console.log('MCP Server Service Worker initialized');
