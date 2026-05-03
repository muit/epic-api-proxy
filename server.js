const fastify = require('fastify')({ logger: true });
const replyFrom = require('fastify-reply-from');

// Configuration
const TARGET_HOST = 'api.epicgames.dev';

fastify.register(replyFrom);

// Middleware
fastify.all('*', async (request, reply) => {
  const url = new URL(request.url, `https://api.epicgames.dev`);

  if (url.pathname === '/epic/oauth/v2/.well-known/openid-configuration') {
    // Modify epic´s openid-configuration to look like ours (proxied)
    if (request.body && typeof request.body === 'object') {
      // Replace paths to those of this fake api
      for (const key in request.body) {
        if (typeof request.body[key] === 'string') {
          request.body[key] = request.body[key].replace('api.epicgames.dev/epic/oauth/v2', 'lab.piperift.com/epic');
        }
      }

      // May not be needed but add this if missing
      if (!request.body.token_endpoint_auth_methods_supported) {
        request.body["token_endpoint_auth_methods_supported"] = "client_secret_basic";
      }
    }
  }
  else if (url.pathname === '/epic/api/oauth/v2/token') {
    // If auth header is missing, try to find it in the body
    if (!request.headers['Authorization'] && request.body && typeof request.body === 'object' && request.body.client_id && request.body.client_secret) {
      request.headers['Authorization'] = `Basic ${Buffer.from(`${request.body.client_id}:${request.body.client_secret}`).toString('base64')}`;
      delete request.body.client_id;
      delete request.body.client_secret;
    }
  }

  // Prevent Epic from rejecting the request due to the wrong Host header
  request.headers["Host"] = "api.epicgames.dev"

  // Proxy the request
  // We use request.url to maintain the path and query
  return reply.from(`https://api.epicgames.dev${request.url}`, {
    method: request.method,
    headers: request.headers,
    body: request.body,
  });
});


const start = async () => {
  try {
    await fastify.listen({ port: process.env.PORT || 3000, host: '0.0.0.0' });
    console.log(`Proxy server listening on ${fastify.server.address().port}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();