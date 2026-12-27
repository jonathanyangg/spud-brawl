import { createRelay } from './relay.js';

const accept = createRelay((code, entry) => process.send({ type: 'list', code, entry }));
process.on('message', (msg, socket) => {
  const done = () => process.send({ type: 'close', ticket: msg.ticket });
  if (socket) accept(msg, socket, done);
  else done();
});
process.on('disconnect', () => process.exit());
