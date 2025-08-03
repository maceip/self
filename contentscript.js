// Content Script - Bridge between web page and service worker
(function() {
  let port = null;
  
  // Inject MCP client library
  const script = document.createElement('script');
  script.src = chrome.runtime.getURL('mcpclient.js');
  script.onload = function() {
    this.remove();
  };
  (document.head || document.documentElement).appendChild(script);

  // Listen for messages from the web page
  window.addEventListener('message', async (event) => {
    // Only accept messages from the same window
    if (event.source !== window) return;

    if (event.data.type === 'MCP_CLIENT_READY') {
      // Establish connection with service worker
      if (!port) {
        port = chrome.runtime.connect({ name: 'mcp-channel' });
        
        port.onMessage.addListener((response) => {
          window.postMessage({
            type: 'MCP_RESPONSE',
            id: response.id,
            response
          }, '*');
        });
      }
    }

    if (event.data.type === 'MCP_REQUEST') {
      if (port) {
        port.postMessage(event.data.payload);
      } else {
        // Fallback to runtime.sendMessage
        chrome.runtime.sendMessage({
          type: 'MCP_REQUEST',
          payload: event.data.payload
        }, (response) => {
          window.postMessage({
            type: 'MCP_RESPONSE',
            id: event.data.payload.id,
            response
          }, '*');
        });
      }
    }
  });
})();
