// Teste das anotações e da aba Ajustes na página de teste (tests/harness), num Chromium separado com perfil temporário:
// editar no lugar, excluir com desfazer, rascunho que sobrevive ao F5, mudança vinda de outra aba, exportar .md.
// Uso: npm run e2e:anotacoes (SHOT=arquivo.png salva fotos no claro e no escuro)
import { runHarness, sleep } from './lib.mjs';

const SHOT = process.env.SHOT || '';

await runHarness(async ({ eval: ev, go, check, key, shot, mouse, send, viewport, toasts, moduleLessons }) => {
  const notes = (vid) => ev(`(JSON.parse(localStorage.getItem('ytk-mock:n:${vid}') || '{"items":[]}').items)`);
  const text = (sel) => ev(`(document.querySelector(${JSON.stringify(sel)}) || {}).innerText || ''`);
  const type = (t) => send('Input.insertText', { text: t });
  const enter = () => key('Enter', 'Enter', { text: '\r', keyCode: 13 });
  const until = async (expr) => { for (let i = 0; i < 60; i++) { if (await ev(expr).catch(() => false)) return true; await sleep(150); } return false; };
  const photos = async (name, clip) => {
    if (!SHOT) return;
    for (const dark of [false, true]) {
      await ev(`document.documentElement.toggleAttribute('dark', ${dark}); document.body.style.background = '${dark ? '#0f0f0f' : '#fff'}'; true`);
      await sleep(250);
      await shot(SHOT.replace('.png', `-${name}-${dark ? 'dark' : 'light'}.png`), { ...clip, y: clip.y + await ev('scrollY') });
    }
  };

  await go('/?seed=pack&reset=1&notes=1', 3000);
  const vid = (await moduleLessons('ex-aprender'))[0];
  const original = await notes(vid);

  // ---------- na aula ----------
  await go('/watch?v=' + vid, 3500);
  await until(`document.querySelectorAll('.ytk-watch-note').length === 3`);
  check('três anotações, em ordem de minuto', await ev(`[...document.querySelectorAll('.ytk-watch-note .ytk-time')].map((x) => x.textContent)`), ['1:05', '3:10', '6:40']);

  // editar: mantém id, minuto e data
  await ev(`document.querySelector('.ytk-watch-note').querySelector('.ytk-note-change').click(); true`);
  await until(`document.activeElement.matches('.ytk-note-edit textarea')`);
  check('editar abre no lugar, com o texto e o cursor', await ev(`document.activeElement.value`), original[0].text);
  await type(' Sempre.');
  await photos('aula', { x: 820, y: 0, width: 460, height: 640 });
  // outra aba adiciona uma anotação no meio da edição: a lista muda e o texto e o cursor ficam
  await ev(`YTK.addNote('${vid}', { t: 10, text: 'de outra aba' }).then(() => true)`);
  await until(`document.querySelectorAll('.ytk-watch-notes > *').length === 4`);
  check('anotação de outra aba aparece sem atrapalhar a edição', await ev(`[document.querySelectorAll('.ytk-watch-note').length, document.activeElement.value, document.activeElement.selectionStart]`),
    [3, original[0].text + ' Sempre.', original[0].text.length + 8]);
  // F5 no meio da edição
  await go('/watch?v=' + vid, 3500);
  await until(`!!document.querySelector('.ytk-note-edit')`);
  check('F5: a edição continua aberta com o texto', await ev(`document.querySelector('.ytk-note-edit textarea').value`), original[0].text + ' Sempre.');
  await ev(`document.querySelector('.ytk-note-edit textarea').focus(); true`);
  await enter();
  await until(`!document.querySelector('.ytk-note-edit')`);
  let n = (await notes(vid)).find((x) => x.id === original[0].id);
  check('Enter salva: texto novo, mesmo id, minuto e data', [n.text, n.t, n.at], [original[0].text + ' Sempre.', original[0].t, original[0].at]);
  check('o foco volta para a anotação', await ev(`document.activeElement.classList.contains('ytk-note-change')`), true);

  // Esc cancela
  await ev(`document.activeElement.click(); true`);
  await until(`document.activeElement.matches('.ytk-note-edit textarea')`);
  await type(' não vale');
  await key('Escape', 'Escape', { keyCode: 27 });
  await until(`!document.querySelector('.ytk-note-edit')`);
  check('Esc cancela a edição', (await notes(vid)).find((x) => x.id === n.id).text, n.text);

  // a mesma anotação muda em outra aba enquanto você edita
  await ev(`document.querySelector('[data-note$="|n2"] .ytk-note-change').click(); true`);
  await until(`document.activeElement.matches('.ytk-note-edit textarea')`);
  await type(' daqui');
  await ev(`YTK.editNote('${vid}', ${JSON.stringify(original[1])}, 'mudou lá').then(() => true)`);
  await enter();
  await until(`!document.querySelector('.ytk-note-msg').hidden`);
  check('conflito: avisa e não grava por cima', [/mudou em outra aba para “mudou lá”/.test(await text('.ytk-note-msg')), (await notes(vid)).find((x) => x.id === 'n2').text], [true, 'mudou lá']);
  await enter();
  await until(`!document.querySelector('.ytk-note-edit')`);
  check('salvar de novo fica com a sua versão', (await notes(vid)).find((x) => x.id === 'n2').text, original[1].text + ' daqui');

  // excluir e desfazer
  const before = await notes(vid);
  await mouse('[data-note$="|n3"] .ytk-note-del');
  await until(`!document.querySelector('[data-note$="|n3"]')`);
  check('excluir tira da lista e oferece desfazer', [(await notes(vid)).length, await toasts()], [3, 'Anotação excluídaDesfazer']);
  await mouse('.ytk-toast-action button');
  await until(`!!document.querySelector('[data-note$="|n3"]')`);
  check('desfazer devolve igual', (await notes(vid)).sort((a, b) => a.at - b.at), before.sort((a, b) => a.at - b.at));

  // rascunho: F5 no mesmo vídeo, outro vídeo e volta
  await ev(`document.querySelector('.ytk-note-form textarea').focus(); true`);
  await type('ideia pela metade');
  const label = await text('.ytk-note-form-foot span');
  await go('/watch?v=' + vid, 3500);
  await until(`document.querySelector('.ytk-note-form textarea').value`);
  check('F5: o rascunho volta com o mesmo minuto', [await ev(`document.querySelector('.ytk-note-form textarea').value`), (await text('.ytk-note-form-foot span')).split(' em ')[1]], ['ideia pela metade', label.split(' em ')[1]]);
  await ev(`window.__ytGo('AAAAAAAAAAA'); true`);
  await sleep(1800);
  check('em outro vídeo o campo está vazio', await ev(`document.querySelector('.ytk-note-form textarea').value`), '');
  await ev(`window.__ytGo('${vid}'); true`);
  await until(`document.querySelector('.ytk-note-form textarea').value`);
  check('de volta, o rascunho está lá', await ev(`document.querySelector('.ytk-note-form textarea').value`), 'ideia pela metade');
  await ev(`document.querySelector('.ytk-note-form textarea').focus(); true`);
  await enter();
  await enter();
  await sleep(700);
  check('Enter duas vezes salva uma só', (await notes(vid)).filter((x) => x.text === 'ideia pela metade').length, 1);
  await go('/watch?v=' + vid, 3500);
  check('salva, o rascunho some', await ev(`document.querySelector('.ytk-note-form textarea').value`), '');

  // ---------- aba Anotações ----------
  const tab = (name) => ev(`[...document.querySelectorAll('.ytk-tab')].find((t) => t.textContent.startsWith('${name}')).click(); true`);
  await go('/', 3000);
  await until(`!!document.querySelector('.ytk-tab')`);
  await tab('Anotações');
  await until(`!!document.querySelector('.ytk-note-line')`);
  await ev(`(() => { const s = document.querySelector('.ytk-notes-toolbar input'); s.value = 'blocos'; s.dispatchEvent(new Event('input')); return true; })()`);
  check('busca continua funcionando', await ev(`document.querySelectorAll('.ytk-note-line').length`), 1);
  await ev(`document.querySelector('.ytk-note-line .ytk-note-change').click(); true`);
  await until(`document.activeElement.matches('.ytk-note-edit textarea')`);
  await type(' E dormir bem.');
  await photos('aba', { x: 0, y: 0, width: 1280, height: 900 });
  await enter();
  await until(`!document.querySelector('.ytk-note-edit')`);
  check('editar na aba, com a busca no lugar', [await text('.ytk-note-line p'), await ev(`document.querySelector('.ytk-notes-toolbar input').value`)], ['Estudar em blocos curtos e espaçados. E dormir bem.', 'blocos']);
  await ev(`document.querySelector('.ytk-note-line .ytk-note-del').click(); true`);
  await until(`!!document.querySelector('.ytk-toast-action')`);
  check('pelo teclado, o foco vai para Desfazer', await ev(`document.activeElement.textContent`), 'Desfazer');
  await ev(`document.activeElement.click(); true`);
  await until(`!!document.querySelector('.ytk-note-line')`);
  check('desfazer na aba', await text('.ytk-note-line p'), 'Estudar em blocos curtos e espaçados. E dormir bem.');

  // exportar .md leva os textos editados
  await ev(`(() => { window.__md = null; const o = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((t) => (window.__md = t)); return o.call(URL, b); }; HTMLAnchorElement.prototype.click = () => {}; return true; })()`);
  await ev(`[...document.querySelectorAll('.ytk-notes-toolbar button')].find((b) => b.textContent.includes('.md')).click(); true`);
  await until(`!!window.__md`);
  const md = await ev(`window.__md`);
  check('exportar .md', [md.startsWith('# Anotações · Focoruja'), md.includes(`- [0:30](https://youtu.be/`), md.includes('E dormir bem.'), md.includes('ideia pela metade')], [true, true, true, true]);

  // a revisão continua contando as anotações editadas
  check('revisão: a anotação editada continua na etapa dela', await ev(`YTK.getAll().then((d) => YTK.dueReviews(d.notes, d.reviews).map((x) => x.key).sort())`), ['n1', 'n2', 'n4', 'n5']);

  // ---------- aba Ajustes ----------
  await tab('Ajustes');
  await until(`!!document.querySelector('.ytk-backup-when')`);
  check('ajustes em grupos no painel', await ev(`[...document.querySelectorAll('.ytk-set-group h2')].map((x) => x.textContent)`), ['Distrações', 'Durante a aula', 'Metas e lembretes', 'Módulos e dados', 'Avançado']);
  check('backup e restaurar no painel', await ev(`[!!document.querySelector('.ytk-backup-now'), !!document.querySelector('.ytk-restore')]`), [true, true]);
  await viewport(1280, 2700);
  await photos('ajustes', { x: 0, y: 0, width: 1280, height: 2700 });
  await viewport(null);
  await ev(`document.querySelector('.ytk-wipe').click(); true`);
  await until(`!!document.querySelector('.ytk-dialog')`);
  await ev(`document.querySelector('.ytk-dialog .ytk-modal-foot button:last-child').click(); true`);
  await until(`!!document.querySelector('.ytk-undo')`);
  check('apagar tudo no painel guarda a cópia', [(await notes(vid)).length, await text('.ytk-undo')], [0, 'Recuperar os dados']);
  await ev(`document.querySelector('.ytk-undo').click(); true`);
  await until(`!!localStorage.getItem('ytk-mock:n:${vid}')`);
  check('e recuperar devolve as anotações', (await notes(vid)).length, 5);

  // o automático espera um passo (Brave): o painel avisa uma vez, e "Agora não" vale para sempre
  await ev(`localStorage.setItem('ytk-mock:backupInfo', JSON.stringify({ since: Date.now(), auto: { error: 'confirm' } })); true`);
  // um aviso por vez: de segunda a quarta o resumo da semana viria antes
  await ev(`YTK.setView({ weekSeen: YTK.weekSummary({ modules: [], progress: {}, stats: { days: {} }, notes: {} }).key }).then(() => true)`);
  await go('/', 3000);
  await until(`!!document.querySelector('.ytk-backup-bar')`);
  check('aviso do passo que falta', await ev(`[document.querySelector('.ytk-backup-bar b').textContent, ...[...document.querySelectorAll('.ytk-backup-bar button')].map((b) => b.textContent)]`), ['Falta um passo para o backup automático.', 'Ligar agora', 'Agora não']);
  await photos('aviso', { x: 0, y: 0, width: 1280, height: 900 });
  await mouse('.ytk-backup-actions button:last-child');
  await until(`!document.querySelector('.ytk-backup-bar')`);
  await go('/', 3000);
  await until(`!!document.querySelector('.ytk-tabs')`);
  check('Agora não: não volta', await ev(`!!document.querySelector('.ytk-backup-bar')`), false);
});
