/** Bounded devnet smoke run. Existing CLI authority; only public evidence is saved. */
import { BN, utils } from '@coral-xyz/anchor';
import { Keypair, PublicKey, Transaction, VersionedTransaction, Connection } from '@solana/web3.js';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { base, resolveEr, submit, createGameSession, revokeGameSession } from '../src/lib/chain';
import { buildCompetitionEvent, buildCompetitionRegistration, competitionEventAddress, competitionRunAddress, buildCompetitionPreparation, readCompetition, competitionSession, competitionAction, collectCompetition, competitionEvent, readCompetitionScores, type CompetitionCommand } from '../src/lib/extraction-chain';
import { verifyRuntimeBinary } from './hunt-release';
import { CHAMBERS } from '../src/game/extraction-chambers';
const reportPath = '../docs/releases/extraction-live-2026-11-30.json';
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
async function main() {
    if (process.argv.includes('--verify-settled')) {
        if (process.env.NEXT_PUBLIC_NETWORK !== 'devnet') throw Error('Devnet only');
        const evidence = JSON.parse(readFileSync(reportPath, 'utf8'));
        const wallet = {
            publicKey: new PublicKey(evidence.player),
            signTransaction: async <T extends Transaction | VersionedTransaction>(): Promise<T> => { throw Error('Read-only verification'); },
            signAllTransactions: async <T extends Transaction | VersionedTransaction>(): Promise<T[]> => { throw Error('Read-only verification'); },
        };
        await verifyRuntimeBinary(base);
        const event = new PublicKey(evidence.event);
        const state = await readCompetition(wallet, event);
        if (!state?.receipt || state.delegated) throw Error('Same entry is not settled');
        evidence.scores = await readCompetitionScores(wallet, event, await competitionEvent(wallet, event, wallet.publicKey));
        evidence.previousReadError = evidence.error;
        delete evidence.error;
        evidence.status = 'settled';
        evidence.finishedAt = new Date().toISOString();
        writeFileSync(reportPath, JSON.stringify(evidence, null, 2) + '\n');
        return;
    }
    if (!process.argv.includes('--send') || process.env.NEXT_PUBLIC_NETWORK !== 'devnet')
        throw Error('Explicit --send and devnet required');
    const recovering = process.argv.includes('--recover');
    if (existsSync(reportPath) && !recovering)
        throw Error('Evidence exists: use explicit --recover for the same prepared entry');
    await verifyRuntimeBinary(base);
    const path = execFileSync('solana', ['config', 'get'], { encoding: 'utf8' }).match(/^Keypair Path:\s*(.+)$/m)?.[1]?.trim();
    if (!path)
        throw Error('No existing CLI signer');
    const key = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, 'utf8'))));
    if (key.publicKey.toBase58() !== 'FcrKifd5HL356zXZ8agnsMSyLdFZgox65Jxe4JTC3avr')
        throw Error('Unexpected test authority');
    const wallet = { publicKey: key.publicKey, signTransaction: async <T extends Transaction | VersionedTransaction>(tx: T): Promise<T> => { if (tx instanceof Transaction)
            tx.partialSign(key);
        else
            tx.sign([key]); return tx; }, signAllTransactions: async <T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]> => Promise.all(txs.map(tx => wallet.signTransaction(tx))) };
    const index = new BN('2026113001'), event = competitionEventAddress(key.publicKey, index), run = competitionRunAddress(event, key.publicKey);
    const previous = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, 'utf8')) : null;
    if (recovering && (!previous || previous.run !== run.toBase58() || previous.transactions.some((t: {
        status: string;
    }) => t.status !== 'confirmed')))
        throw Error('Reconcile signed transactions before recovery');
    process.env.NEXT_PUBLIC_EXTRACTION_EVENT = event.toBase58();
    process.env.NEXT_PUBLIC_EXTRACTION_ORGANIZER = key.publicKey.toBase58();
    const transactions: {
        label: string;
        signature: string;
        endpoint: string;
        status: string;
        at: string;
        confirmationMs: number;
    }[] = previous?.transactions ?? [];
    const evidence: Record<string, unknown> = { cluster: 'devnet', rules: 1, event: event.toBase58(), organizer: key.publicKey.toBase58(), player: key.publicKey.toBase58(), run: run.toBase58(), startedAt: new Date().toISOString(), transactions, status: 'in-progress', limitations: 'Existing authority automation, not fresh-wallet or manual Phantom evidence' };
    if (previous) {
        Object.assign(evidence, previous);
        evidence.status = 'recovering';
        evidence.previousError = previous.error;
        delete evidence.error;
    }
    const save = () => writeFileSync(reportPath, JSON.stringify(evidence, null, 2) + '\n');
    save();
    let label = '';
    const original = Connection.prototype.sendRawTransaction;
    Connection.prototype.sendRawTransaction = async function (raw, options) {
        const tx = Transaction.from(raw), record = { label, signature: utils.bytes.bs58.encode(tx.signature!), endpoint: this.rpcEndpoint, status: 'signed-before-send', at: new Date().toISOString(), confirmationMs: 0 };
        transactions.push(record);
        save();
        try {
            const sig = await original.call(this, raw, options);
            record.status = 'broadcast';
            save();
            return sig;
        }
        catch (e) {
            record.status = 'uncertain';
            save();
            throw e;
        }
    };
    const step = async (name: string, fn: () => Promise<unknown>) => { label = name; const start = Date.now(); await fn(); const last = transactions.at(-1); if (last?.label === name) {
        last.status = 'confirmed';
        last.confirmationMs = Date.now() - start;
    } save(); };
    const snapshot = async () => { const s = await readCompetition(wallet, event); if (!s)
        throw Error('Run unavailable; recover same entry'); return s; };
    try {
        const existing = await base.getAccountInfo(run);
        if (existing && !recovering)
            throw Error('Existing run: recover it');
        if (recovering && !['prepared', 'active'].includes((await snapshot()).phase))
            throw Error('Terminal entry: settle it separately');
        const now = Math.floor(Date.now() / 1000);
        if (!existing)
            await step('create-test-event', async () => submit(base, wallet, await buildCompetitionEvent(wallet, index, Array(32).fill(42), now + 30, now + 86400)));
        if (!existing)
            await step('register-existing-test-authority', async () => submit(base, wallet, await buildCompetitionRegistration(wallet, event, key.publicKey)));
        if (!existing)
            await step('combined-create-and-delegate', async () => submit(base, wallet, await buildCompetitionPreparation(wallet, event)));
        let route = await resolveEr(run);
        for (let i = 0; i < 30 && !route.connection; i++) {
            await pause(1000);
            route = await resolveEr(run);
        }
        if (!route.connection)
            throw Error('Delegation pending; preserve same run');
        evidence.erBinary = await verifyRuntimeBinary(route.connection);
        save();
        if (recovering && previous.session) {
            if (!(await snapshot()).state.sessionSigner.equals(PublicKey.default))
                await step('revoke-previous-run-session', async () => competitionSession(wallet, await snapshot(), null));
            const token = new PublicKey(previous.session.token);
            if (await base.getAccountInfo(token))
                await step('close-previous-unbound-session-token', async () => revokeGameSession(wallet, token));
            evidence.previousSession = previous.session;
            save();
        }
        let session: Awaited<ReturnType<typeof createGameSession>>['session'] | undefined;
        await step('create-session', async () => { session = (await createGameSession(wallet)).session; evidence.session = { signer: session.signer.publicKey.toBase58(), token: session.token.toBase58(), expiresAt: session.expiresAt }; save(); });
        await step('authorize-session-on-er', async () => competitionSession(wallet, await snapshot(), session!));
        const act = async (name: string, command: CompetitionCommand) => step(name, async () => competitionAction(wallet, await snapshot(), command, session));
        if (!existing)
            await pause(Math.max(0, (now + 31) * 1000 - Date.now()));
        if ((await snapshot()).phase === 'prepared')
            await act('start', { start: {} });
        const arena = ['################', '#..............#', '#..............#', '#....#....#....#', '#....#....#....#', '#....#....#....#', '#..............#', '#..............#', '#..............#', '################'];
        async function walkTo(tx: number, ty: number) {
            for (let guard = 0; guard < 100; guard++) {
                const s = await snapshot(), { x, y, chamber } = s.state;
                if (x === tx && y === ty)
                    return;
                if (s.phase !== 'active')
                    throw Error('Run ended before walk completed');
                const map = chamber === 255 ? arena : CHAMBERS[chamber].map, queue: [
                    number,
                    number,
                    number[]
                ][] = [[x, y, []]], seen = new Set([`${x},${y}`]);
                let path: number[] | undefined;
                for (let i = 0; i < queue.length; i++) {
                    const [cx, cy, p] = queue[i];
                    if (cx === tx && cy === ty) {
                        path = p;
                        break;
                    }
                    for (const [d, dx, dy] of [[0, 0, -1], [1, 1, 0], [2, 0, 1], [3, -1, 0]]) {
                        const nx = cx + dx, ny = cy + dy, k = `${nx},${ny}`;
                        if (map[ny]?.[nx] !== '.' || seen.has(k))
                            continue;
                        seen.add(k);
                        queue.push([nx, ny, [...p, d]]);
                    }
                }
                if (!path?.length)
                    throw Error('No legal path');
                await pause(1100);
                await act(`move-${chamber}-${x}-${y}`, { move: { path: path.slice(0, 4) } });
            }
            throw Error('Walk bound exceeded');
        }
        await walkTo(3, 2);
        await act('enter-safe-room', { enter: { room: 0 } });
        await walkTo(11, 2);
        await act('open-safe-room', { open: { heal: false } });
        evidence.opened = (await snapshot()).state.opened;
        save();
        await walkTo(2, 7);
        await act('leave-safe-room', { leave: {} });
        await walkTo(13, 8);
        await act('begin-extraction', { beginExtract: {} });
        await pause(3100);
        await act('finish-extraction', { finishExtract: {} });
        const final = await snapshot();
        evidence.final = { phase: final.phase, hp: final.state.hp, banked: final.state.banked, nonce: final.state.nonce.toString() };
        save();
        await step('revoke-run-session', async () => competitionSession(wallet, await snapshot(), null));
        await step('close-base-session-token', async () => revokeGameSession(wallet, session!.token));
        await step('commit-and-undelegate', async () => collectCompetition(wallet, await snapshot()));
        for (let i = 0; i < 60; i++) {
            if (!(await resolveEr(run)).delegated)
                break;
            await pause(1000);
        }
        if ((await resolveEr(run)).delegated)
            throw Error('Commit pending; recover same run');
        await step('base-receipt', async () => collectCompetition(wallet, await snapshot()));
        evidence.idempotentClientCollection = await collectCompetition(wallet, await snapshot());
        evidence.scores = await readCompetitionScores(wallet, event, await competitionEvent(wallet, event, key.publicKey));
        evidence.status = 'settled';
        evidence.finishedAt = new Date().toISOString();
        save();
    }
    catch (error) {
        evidence.status = 'needs-recovery';
        evidence.error = String(error);
        save();
        throw error;
    }
    finally {
        Connection.prototype.sendRawTransaction = original;
    }
}
main().catch(e => { console.error(String(e)); process.exitCode = 1; });
