// A tiny stand-in for the real API. It only answers requests that carry the
// secret token, which the browser never sees.
import { createServer } from 'node:http';

const pets = [
  { id: 1, name: 'Rex' },
  { id: 2, name: 'Milo' },
];
const photos = new Map();
const watchers = new Set();
const announce = (pet) => {
  for (const res of watchers) res.write(`data: ${JSON.stringify(pet)}\n\n`);
};

createServer(async (req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.headers.authorization !== 'Bearer demo-secret') return send(401, { message: 'no token' });
  if (req.url === '/pets/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.flushHeaders();
    watchers.add(res);
    console.log(`watching: ${watchers.size}`);
    res.on('close', () => {
      watchers.delete(res);
      console.log(`watching: ${watchers.size}`);
    });
    return;
  }
  if (req.method === 'GET' && req.url.endsWith('/photo')) {
    const photo = photos.get(Number(req.url.split('/')[2]));
    if (!photo) return send(404, { message: 'no photo' });
    res.writeHead(200, {
      'content-disposition': `inline; filename="${encodeURIComponent(photo.name)}"`,
      'content-type': photo.type,
    });
    res.end(Buffer.from(await photo.arrayBuffer()));
    return;
  }
  if (req.method === 'PUT') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const form = await new Response(Buffer.concat(chunks), {
      headers: { 'content-type': req.headers['content-type'] },
    }).formData();
    const pet = pets.find(({ id }) => id === Number(req.url.split('/')[2]));
    if (!pet) return send(404, { message: 'no such pet' });
    const photo = form.get('photo');
    pet.photo = `${photo.name}, ${photo.size} bytes`;
    photos.set(pet.id, photo);
    announce(pet);
    return send(200, pet);
  }
  if (req.method === 'POST') {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const pet = { id: pets.length + 1, name: JSON.parse(raw).name };
    pets.push(pet);
    announce(pet);
    return send(201, pet);
  }
  const limit = Number(new URL(req.url, 'http://x').searchParams.get('limit')) || pets.length;
  send(200, pets.slice(0, limit));
}).listen(4000, () => console.log('API on http://localhost:4000'));
