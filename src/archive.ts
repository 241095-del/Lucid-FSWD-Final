import { Entity, PrimaryColumn, Column, Index } from "typeorm";
import {
  IsInt,
  Min,
  Max,
  IsString,
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  Matches,
  Length,
} from "class-validator";
export class CorrectionInput {
  @Matches(/^[A-Z]$/) world!: string;
  @IsInt() @Min(1) @Max(3) start!: number;
  @IsInt() @Min(2) @Max(4) end!: number;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @Matches(/^[+X-]{4}$/, { each: true })
  tiles!: string[];
  @IsString() @Length(1, 300) reason!: string;
}
@Entity()
@Index(["revision", "sequence"], { unique: true })
export class Correction {
  @PrimaryColumn() uid!: string;
  @Column() revision!: string;
  @Column("integer") sequence!: number;
  @Column() world!: string;
  @Column("integer") start!: number;
  @Column("integer") end!: number;
  @Column("simple-json") tiles!: string[];
  @Column() reason!: string;
  @Column() author!: string;
}
@Entity()
export class AtlasRevision {
  @PrimaryColumn() revision!: string;
  @Column("text") originalBase64!: string;
  @Column("text") canonical!: string;
}
