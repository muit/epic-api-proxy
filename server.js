const Fastify = require('fastify');
const qs = require('node:querystring');
const { text } = require('node:stream/consumers');

const fastify = require('fastify')({ logger: true });

fastify.register(require('@fastify/http-proxy'), {
  upstream: 'https://api.epicgames.dev',
  prefix: '/epic',
  rewritePrefix: '/epic',
  preHandler: async (request, reply) => {
    if (request.url.includes('/epic/oauth/v2/token') && request.body) {
      const rawBody = await text(request.body)
      request.body = rawBody; // Reassign the body to still send it

      const body = qs.parse(rawBody);
      const { client_id, client_secret } = body;
      if (client_id && client_secret) {
        console.log("Changed Authentication from body to header since Epic only accepts that.")
        const auth = Buffer.from(`${client_id}:${client_secret}`).toString('base64');
        request.headers['Authorization'] = `Basic ${auth}`;
        request.headers['content-type'] = 'application/x-www-form-urlencoded';
      }
    }
  },
  replyOptions: {
    rewriteRequestHeaders: (originalReq, headers) => {
      // Disable GZIP/compression for the route we want to read.
      if (originalReq.url.includes('/epic/oauth/v2/.well-known/openid-configuration')) {
        delete headers['accept-encoding'];
      }
      return headers;
    },
    onResponse: async (request, reply, res) => {
      if (request.url.includes('/epic/oauth/v2/.well-known/openid-configuration')) {
        let body = await text(res.stream);
        body = body.replace(/api\.epicgames\.dev/g, request.hostname);
        try { // Add auth method supported
          const jsonBody = JSON.parse(body);
          if (!jsonBody.token_endpoint_auth_methods_supported) {
            jsonBody.token_endpoint_auth_methods_supported = 'client_secret_basic';
          }
          body = JSON.stringify(jsonBody);
        } catch (err) { } // We dont care if it fails

        reply.code(res.statusCode);
        for (const [key, value] of Object.entries(res.headers)) {
          const lowerKey = key.toLowerCase();
          if (
            lowerKey !== 'content-length' &&
            lowerKey !== 'transfer-encoding' &&
            lowerKey !== 'content-encoding'
          ) {
            reply.header(key, value);
          }
        }
        reply.send(body);
      }
      else {
        reply.send(res.stream);
      }
    }
  }
});

const start = async () => {
  try {
    await fastify.listen({ port: process.env.PORT || 3011, host: '0.0.0.0' });
    console.log(`Proxy server listening on ${fastify.server.address().port}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();