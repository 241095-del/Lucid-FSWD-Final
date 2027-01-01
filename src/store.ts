import { MarginNote, Dispatch, Bulletin } from "./mail";
import { Correction, AtlasRevision } from "./archive";
import {
  DataSource,
  Entity,
  Column,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  Index,
} from "typeorm";
import {
  Injectable,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { createClient } from "redis";
import { Command, State, decide, opening, view } from "./dive";
import { Counter } from "prom-client";
@Entity()
export class Dive {
  @PrimaryColumn() id!: string;
  @Column("simple-json") state!: State;
}
@Entity()
@Index(["dive", "version"], { unique: true })
@Index(["dive", "key"], { unique: true })
export class Decision {
  @PrimaryGeneratedColumn() seq!: number;
  @Column() dive!: string;
  @Column() version!: number;
  @Column() actor!: string;
  @Column() key!: string;
  @Column("simple-json") command!: Command;
  @Column("simple-json") snapshot!: State;
  @Column() at!: string;
}
const url = process.env.DATABASE_URL;
const common = {
  entities: [
    Dive,
    Decision,
    MarginNote,
    Dispatch,
    Bulletin,
    Correction,
    AtlasRevision,
  ],
  synchronize: !url,
};
export const db = new DataSource(
  url
    ? { type: "postgres", url, ...common }
    : {
        type: "sqljs",
        location: process.env.DB_FILE || "lucid.sqlite",
        autoSave: true,
        ...common,
      },
);
const hits = new Counter({
  name: "lucid_cache_reads_total",
  help: "Read paths",
  labelNames: ["result"],
});
const commits = new Counter({
  name: "lucid_decisions_total",
  help: "Decisions",
  labelNames: ["action"],
});
const cache = process.env.REDIS_URL
  ? createClient({ url: process.env.REDIS_URL, disableOfflineQueue: true })
  : null;
cache?.on("error", () => console.warn("Cache offline"));
export async function init() {
  await db.initialize();
  if (cache)
    void cache.connect().catch(() => console.warn("Cache unavailable"));
}
@Injectable()
export class Ledger {
  private tail = Promise.resolve();
  async events(id: string) {
    return db
      .getRepository(Decision)
      .find({ where: { dive: id }, order: { version: "ASC" } });
  }
  async read(id: string, cut?: number) {
    // Read committed head first; cache entries identify immutable snapshots only.
    const head =
      (await db.getRepository(Dive).findOneBy({ id }))?.state ?? opening();
    const v = cut ?? head.version;
    if (!Number.isInteger(v) || v < 0 || v > head.version)
      throw new BadRequestException("Unknown version");
    const k = "dive:" + id + ":v" + v;
    const cached = cache?.isReady ? await cache.get(k).catch(() => null) : null;
    if (cached) {
      hits.inc({ result: "hit" });
      return JSON.parse(cached);
    }
    hits.inc({ result: "miss" });
    const snapshot =
      v === head.version
        ? head
        : v === 0
          ? opening()
          : (
              await db
                .getRepository(Decision)
                .findOneBy({ dive: id, version: v })
            )?.snapshot;
    if (!snapshot) throw new BadRequestException("Unknown version");
    if (cache?.isReady)
      await cache
        .set(k, JSON.stringify(snapshot), { EX: 20 })
        .catch(() => null);
    return snapshot;
  }
  async apply(id: string, c: Command, actor: string) {
    const run = () =>
      db.transaction(async (manager) => {
        const repo = manager.getRepository(Dive);
        if (url)
          await manager.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
            id,
          ]);
        let dive = await repo.findOne({
          where: { id },
          ...(url ? { lock: { mode: "pessimistic_write" as const } } : {}),
        });
        if (!dive) dive = repo.create({ id, state: opening() });
        const journal = manager.getRepository(Decision);
        const prev = await journal.findOneBy({ dive: id, key: c.key });
        if (prev) {
          if (
            prev.actor !== actor ||
            require("../scripts/strategy.cjs").canonical(prev.command) !==
              require("../scripts/strategy.cjs").canonical(
                JSON.parse(JSON.stringify(c)),
              )
          )
            throw new ConflictException("Key taken");
          return view(prev.snapshot);
        }
        dive.state = decide(dive.state, c, actor);
        await repo.save(dive);
        await journal.insert({
          dive: id,
          version: dive.state.version,
          key: c.key,
          actor,
          command: c,
          snapshot: dive.state,
          at: new Date().toISOString(),
        });
        await manager.insert(Dispatch, {
          uid: id + ":" + dive.state.version,
          dive: id,
          version: dive.state.version,
          sent: false,
        });
        return view(dive.state);
      });
    const op = url ? run() : this.tail.then(run);
    if (!url)
      this.tail = op.then(
        () => {},
        () => {},
      );
    const state = await op;
    commits.inc({ action: c.action });
    if (cache?.isReady) await cache.del("dive:" + id).catch(() => null);
    return state;
  }
}
