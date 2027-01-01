import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import {
  IsInt,
  IsString,
  IsIn,
  Matches,
  IsOptional,
  Length,
  Min,
} from "class-validator";
import {
  atlas,
  Seat,
  Frame,
  score,
  cue,
  exactCertificate,
  atlasRevision,
  Policy,
} from "./logic";
import { randomBytes, randomUUID } from "node:crypto";
export class Login {
  @IsIn(["iris", "echo", "keeper"]) name!: string;
  @IsString() @Length(8, 120) password!: string;
}
export class Command {
  @Matches(/^[A-Za-z0-9_-]{1,80}$/) key!: string;
  @IsOptional() @IsInt() @Min(0) version?: number;
  @IsOptional() @IsInt() @Min(1) beat?: number;
  @IsOptional() @IsIn(["rehearsal", "official"]) kind?: string;
  @IsOptional() @IsString() ticketIndex?: string;
  @IsIn(["open", "choose", "publish"]) action!: string;
  @IsOptional() @IsString() world?: string;
  @IsOptional() @IsIn(["silent", "iris", "echo"]) channel?: string;
  @IsOptional() @IsIn(["iris", "echo"]) seat?: Seat;
  @IsOptional() @IsIn([0, 1]) bit?: number;
}
export type State = {
  phase: string;
  version: number;
  world: string;
  channel: string;
  trace: Frame[];
  pending: Partial<Frame>;
  revision?: string;
  kind?: string;
  drawn?: {
    id: string;
    index: string;
    start: string;
    end: string;
    total: string;
    testMode: boolean;
    policy: Policy;
    certificate: any;
  };
};
export function opening(): State {
  return {
    phase: "Asleep",
    version: 0,
    world: "",
    channel: "silent",
    trace: [],
    pending: {},
  };
}
function unbiased(n: bigint): bigint {
  if (n <= 0n) throw new BadRequestException("Empty lottery");
  const size = Math.ceil(n.toString(2).length / 8);
  const limit = 1n << BigInt(size * 8),
    cutoff = limit - (limit % n);
  for (;;) {
    const x = BigInt("0x" + randomBytes(size).toString("hex"));
    if (x < cutoff) return x % n;
  }
}
export function decide(before: State, c: Command, actor: string) {
  if (actor !== (c.action === "choose" ? c.seat : "keeper"))
    throw new ForbiddenException();
  if (c.action === "choose") {
    const beat = before.trace.length + 1;
    // Legacy starter versions in this beat are accepted; new clients use the stable beat.
    if (
      c.beat !== undefined
        ? c.beat !== beat
        : c.version !== 2 * beat - 1 && c.version !== 2 * beat
    )
      throw new ConflictException("Beat changed");
    if (
      c.world !== undefined ||
      c.channel !== undefined ||
      c.kind !== undefined ||
      c.ticketIndex !== undefined
    )
      throw new BadRequestException("Unexpected choice field");
  } else {
    if (c.version !== before.version)
      throw new ConflictException("Snapshot changed");
    if (c.seat !== undefined || c.bit !== undefined || c.beat !== undefined)
      throw new BadRequestException("Unexpected command field");
    if (
      c.action === "publish" &&
      (c.world !== undefined ||
        c.channel !== undefined ||
        c.kind !== undefined ||
        c.ticketIndex !== undefined)
    )
      throw new BadRequestException("Unexpected publish field");
  }
  const s = structuredClone(before);
  if (c.action === "open" && s.phase === "Asleep") {
    if (!atlas.worlds.some((w) => w.id === c.world))
      throw new BadRequestException("Unknown world");
    s.world = c.world!;
    s.channel = c.channel ?? "silent";
    s.phase = "Dreaming";
    s.revision = atlasRevision();
    s.kind = c.kind || "rehearsal";
    if (s.kind === "official") {
      const certificate = exactCertificate(s.channel);
      if (certificate.status !== "certified")
        throw new ConflictException("No safe policy");
      const total = BigInt(certificate.tickets);
      if (
        c.ticketIndex !== undefined &&
        (process.env.ALLOW_TEST_DRAW !== "1" || !/^\d+$/.test(c.ticketIndex))
      )
        throw new BadRequestException("Recorded draw requires test mode");
      const index =
        c.ticketIndex === undefined ? unbiased(total) : BigInt(c.ticketIndex);
      if (index < 0n || index >= total)
        throw new BadRequestException("Ticket out of range");
      let start = 0n;
      for (const entry of certificate.entries) {
        const end = start + BigInt(entry.weight);
        if (index < end) {
          s.drawn = {
            id: randomUUID(),
            index: String(index),
            start: String(start),
            end: String(end),
            total: String(total),
            testMode: c.ticketIndex !== undefined,
            policy: entry.policy,
            certificate,
          };
          break;
        }
        start = end;
      }
    } else if (c.ticketIndex !== undefined)
      throw new BadRequestException("Ticket on rehearsal");
  } else if (s.phase === "Dreaming" && c.action === "choose") {
    if (!c.seat || c.bit === undefined || s.pending[c.seat] !== undefined)
      throw new ConflictException("Seat unavailable");
    if (s.drawn) {
      const w = atlas.worlds.find((x) => x.id === s.world)!;
      if (s.drawn.policy[cue(w, c.seat, s.trace, s.channel).key] !== c.bit)
        throw new ConflictException(
          "Action is not prescribed by your local policy",
        );
    }
    s.pending[c.seat] = c.bit;
    if (s.pending.iris !== undefined && s.pending.echo !== undefined) {
      s.trace.push(s.pending as Frame);
      s.pending = {};
      if (s.trace.length === atlas.weights.length) s.phase = "Awake";
    }
  } else if (c.action === "publish" && s.phase === "Awake")
    s.phase = "Published";
  else throw new ConflictException("Unavailable decision");
  s.version++;
  return s;
}
export function view(s: State) {
  return { ...s, title: atlas.title };
}
export function project(s: State, actor: string) {
  const w = atlas.worlds.find((x) => x.id === s.world);
  if (!w) return { phase: s.phase, version: s.version, title: atlas.title };
  if (actor === "keeper" || s.phase === "Published")
    return { ...view(s), result: score(w, s.trace) };
  const seat = actor as Seat;
  const signal = cue(w, seat, s.trace, s.channel);
  const submitted = s.pending[seat] !== undefined;
  const localVersion = 1 + 2 * s.trace.length + (submitted ? 1 : 0);
  return {
    version: localVersion,
    phase: s.phase,
    channel: s.channel,
    title: atlas.title,
    beat: s.trace.length + 1,
    submitted,
    signal,
    revision: s.revision,
    kind: s.kind,
    ...(s.drawn
      ? {
          prescribed: s.drawn.policy[signal.key],
          localPolicy: Object.fromEntries(
            Object.entries(s.drawn.policy).filter(([k]) =>
              k.startsWith(seat + "/"),
            ),
          ),
        }
      : {}),
  };
}
