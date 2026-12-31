import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomRefusal, RoomSync } from './roomSync.ts';

const project = (more = {}) => ({ id: 'p', name: 'Biblioteca', description: '', client: '', updatedAt: '2027-01-01', scheduleTasks: [], domainConcepts: [], ...more });
const until = async (isDone, what) => {
  for (let i = 0; i < 400; i++) {
    if (isDone()) return;
    await new Promise(done => setTimeout(done, 5));
  }
  assert.fail(`não aconteceu: ${what}`);
};
const pause = ms => new Promise(done => setTimeout(done, ms));

/** The database of the room, with what the network can do to the answers. */
const newServer = first => {
  const server = { revision: 1, project: first, isDown: false, refusal: null, openDelays: [], saveDelays: [], opens: 0, saves: 0, listeners: new Set(), hasLiveChannel: true, loseAnswers: 0 };
  const fail = () => {
    if (server.isDown) throw new Error('Failed to fetch');
    if (server.refusal) throw new RoomRefusal(server.refusal);
  };
  server.lineOf = person => ({
    open: async () => {
      server.opens++;
      fail();
      const answer = structuredClone({ revision: server.revision, project: server.project });
      await pause(server.openDelays.shift() ?? 1);
      return answer;
    },
    save: async (mine, revision) => {
      server.saves++;
      await pause(server.saveDelays.shift() ?? 1);
      fail();
      if (revision !== server.revision) return structuredClone({ revision: server.revision, project: server.project });
      server.project = structuredClone(mine);
      server.revision++;
      if (server.loseAnswers > 0) {
        server.loseAnswers--;
        throw new Error('Failed to fetch');
      }
      return { revision: server.revision };
    },
    announce: () => server.hasLiveChannel && [...server.listeners].filter(other => other !== person).forEach(other => other.sync.news())
  });
  return server;
};
const enter = (server, waits = { edit: 5, retry: 10, longestRetry: 20 }) => {
  const person = { project: structuredClone(server.project), state: 'saved', copies: [] };
  person.sync = new RoomSync(server.lineOf(person), { revision: server.revision, project: structuredClone(server.project) }, {
    current: () => person.project,
    receive: join => { person.project = join(person.project); },
    show: (state, reason) => { person.state = state; person.reason = reason; },
    keepCopy: theirs => person.copies.push(theirs)
  }, waits);
  person.write = change => { person.project = { ...person.project, ...change }; person.sync.changed(); };
  server.listeners.add(person);
  return person;
};
const isSettled = (server, ...people) => () => people.every(p => p.state === 'saved' && JSON.stringify(p.project) === JSON.stringify(server.project));

test('what one writes reaches the other, and nobody sends it back', async () => {
  const server = newServer(project());
  const [ana, beto] = [enter(server), enter(server)];
  ana.write({ client: 'Ifes' });
  await until(() => beto.project.client === 'Ifes', 'Beto recebe');
  await pause(40);
  assert.equal(server.saves, 1);
});

test('the version of a colleague that arrives before the send does not erase what was written here', async () => {
  const server = newServer(project());
  const [ana, beto] = [enter(server, { edit: 60, retry: 10, longestRetry: 20 }), enter(server)];
  ana.write({ client: 'Ifes' });
  beto.write({ description: 'Livros' });
  await until(() => server.revision === 3, 'as duas gravações');
  await until(isSettled(server, ana, beto), 'as telas iguais');
  assert.deepEqual([server.project.client, server.project.description], ['Ifes', 'Livros']);
});

test('without network the state says so, it tries again alone, and the work of both stays', async () => {
  const server = newServer(project());
  const [ana, beto] = [enter(server), enter(server)];
  server.isDown = true;
  ana.write({ client: 'Ifes' });
  await until(() => ana.state === 'offline', 'Ana sabe que não foi salvo');
  ana.write({ description: 'Livros' });
  await pause(30);
  server.isDown = false;
  beto.write({ name: 'Biblioteca central' });
  await until(() => isSettled(server, ana, beto)() && server.project.client === 'Ifes', 'as telas iguais');
  assert.deepEqual([server.project.name, server.project.description], ['Biblioteca central', 'Livros']);
  assert.equal(ana.copies.length, 0);
});

test('back from a time without network, what the group had in the same field is kept in a copy', async () => {
  const server = newServer(project());
  const [ana, beto] = [enter(server), enter(server)];
  server.isDown = true;
  ana.write({ client: 'De Ana' });
  await until(() => ana.state === 'offline', 'Ana sem rede');
  server.project = { ...server.project, client: 'De Beto' };
  server.revision++;
  server.isDown = false;
  await until(() => ana.state === 'saved' && server.project.client === 'De Ana', 'Ana de volta');
  assert.deepEqual(ana.copies.map(c => c.client), ['De Beto']);
  await until(isSettled(server, ana, beto), 'as telas iguais');
});

test('who missed the news does not save an old version over the group', async () => {
  const server = newServer(project());
  const [ana, beto] = [enter(server), enter(server)];
  server.hasLiveChannel = false;
  beto.write({ description: 'Livros' });
  await until(() => server.project.description === 'Livros', 'Beto grava');
  assert.equal(ana.project.description, '');
  ana.write({ client: 'Ifes' });
  await until(() => server.project.client === 'Ifes', 'Ana grava');
  assert.equal(server.project.description, 'Livros');
  assert.equal(ana.project.description, 'Livros');
});

test('the channel is back: it asks for what it missed', async () => {
  const server = newServer(project());
  const [ana, beto] = [enter(server), enter(server)];
  server.hasLiveChannel = false;
  beto.write({ description: 'Livros' });
  await until(() => server.revision === 2, 'Beto grava');
  ana.sync.news();
  await until(() => ana.project.description === 'Livros', 'Ana recebe');
});

test('slow answers do not put an old version on the screen', async () => {
  const server = newServer(project());
  const [ana, beto] = [enter(server), enter(server)];
  server.openDelays = [60];
  beto.write({ description: 'Livros' });
  await until(() => server.opens === 1, 'Ana pergunta');
  ana.write({ client: 'Primeiro' });
  server.saveDelays = [40];
  await pause(20);
  ana.write({ client: 'Segundo' });
  await until(() => isSettled(server, ana, beto)() && server.project.client === 'Segundo', 'as telas iguais');
  assert.equal(server.project.description, 'Livros');
});

test('the answer was lost on the way, and what was saved is not a change of someone else', async () => {
  const server = newServer(project());
  const ana = enter(server);
  server.loseAnswers = 1;
  ana.write({ client: 'Ifes', domainConcepts: [{ id: 'a', name: 'Aluno' }] });
  await until(() => ana.state === 'offline', 'a resposta se perde');
  ana.write({ domainConcepts: [{ id: 'a', name: 'Leitor' }] });
  await until(isSettled(server, ana), 'a tela igual ao banco');
  assert.deepEqual(server.project.domainConcepts, [{ id: 'a', name: 'Leitor' }]);
  assert.equal(ana.copies.length, 0);
});

test('the answer was lost on the way: the colleague still hears of the change', async () => {
  const server = newServer(project());
  const [ana, beto] = [enter(server), enter(server)];
  server.loseAnswers = 1;
  ana.write({ client: 'Ifes' });
  await until(isSettled(server, ana, beto), 'Beto recebe sem ninguém escrever de novo');
  assert.equal(beto.project.client, 'Ifes');
});

test('both online write in the same place: what the colleague wrote is kept once, and not at each save', async () => {
  const server = newServer(project());
  const [ana, beto] = [enter(server, { edit: 60, retry: 10, longestRetry: 20 }), enter(server)];
  for (const text of ['A', 'A biblioteca', 'A biblioteca empresta']) {
    ana.write({ description: text });
    beto.write({ description: `Beto: ${text}` });
    await until(isSettled(server, ana, beto), 'as telas iguais');
  }
  assert.equal(server.project.description, 'A biblioteca empresta');
  assert.deepEqual(ana.copies.map(c => c.description), ['Beto: A']);
  ana.write({ client: 'De Ana' });
  beto.write({ client: 'De Beto' });
  await until(isSettled(server, ana, beto), 'as telas iguais');
  assert.deepEqual(ana.copies.map(c => c.client), ['', 'De Beto']);
});

test('while an answer takes long, the state does not say that all is saved', async () => {
  const server = newServer(project());
  const ana = enter(server);
  server.openDelays = [80];
  ana.sync.news();
  await until(() => server.opens === 1, 'Ana pergunta');
  ana.write({ client: 'Ifes' });
  await pause(30);
  assert.equal(ana.state, 'saving');
  await until(isSettled(server, ana), 'a tela igual ao banco');
});

test('leaving sends what was still here, and says when it could not', async () => {
  const server = newServer(project());
  const ana = enter(server, { edit: 5000, retry: 5000, longestRetry: 5000 });
  ana.write({ client: 'Ifes' });
  assert.equal(await ana.sync.finish(), true);
  assert.equal(server.project.client, 'Ifes');
  server.isDown = true;
  ana.write({ client: 'Outro' });
  assert.equal(await ana.sync.finish(), false);
  ana.sync.stop();
});

test('a refusal says why, and does not insist until something changes', async () => {
  const server = newServer(project());
  const ana = enter(server);
  server.refusal = 'O projeto passa de 3 MB.';
  ana.write({ client: 'Ifes' });
  await until(() => ana.state === 'refused', 'a recusa');
  assert.equal(ana.reason, 'O projeto passa de 3 MB.');
  const { saves } = server;
  await pause(60);
  assert.equal(server.saves, saves);
  server.refusal = null;
  ana.write({ client: 'Ifes Serra' });
  await until(() => ana.state === 'saved' && server.project.client === 'Ifes Serra', 'volta a salvar');
});

test('after stopping, nothing arrives', async () => {
  const server = newServer(project());
  const [ana, beto] = [enter(server), enter(server)];
  server.openDelays = [30];
  beto.write({ description: 'Livros' });
  await until(() => server.opens === 1, 'Ana pergunta');
  ana.sync.stop();
  await pause(60);
  assert.equal(ana.project.description, '');
});
