import * as THREE from "three"
import { CatBody } from "./cat/coat.ts"
import { cutMark } from "./front.ts"
import { createStamp, Hall } from "./hall.ts"
import { Hill } from "./hill.ts"
import { Room } from "./room.ts"
import { Stage } from "./stage.ts"
import { ABSURD, TIRED_YES } from "./words.ts"
import { lang, t } from "../../shared/i18n.ts"

/** Lets the page breathe between two pieces of work. */
const breathe = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** Every place of the visit, built one after the other while the first questions are asked. */
export class World {
  readonly stage: Stage
  readonly mark: HTMLCanvasElement
  readonly stamp: HTMLCanvasElement
  private room: Promise<Room> | null
  private hall: Promise<Hall> | null = null
  private hill: Promise<Hill> | null = null
  private cat: Promise<CatBody> | null = null

  constructor(canvas: HTMLCanvasElement, album: HTMLCanvasElement) {
    this.stage = new Stage(canvas, album)
    this.mark = cutMark(t(ABSURD.mark.fr, ABSURD.mark.en), "#3f2b86")
    this.stamp = this.drawStamp()
    this.room = this.build(() => new Room())
  }

  private async build<T extends Room | Hall | Hill>(create: () => T): Promise<T> {
    await breathe()
    const place = create()
    await this.stage.prepare(place)
    return place
  }

  /** Builds what comes later, while nobody is waiting for it. */
  async prepareRest(): Promise<void> {
    await this.room
    this.hall ??= this.build(() => new Hall(this.mark))
    await this.hall
    this.hill ??= this.build(() => new Hill(TIRED_YES[lang]))
    await this.hill
    await this.takeCat()
  }

  /** Each place is only used once: a new visit finds everything as it was. */
  takeRoom(): Promise<Room> {
    const room = this.room ?? this.build(() => new Room())
    this.room = null
    return room
  }

  takeHall(): Promise<Hall> {
    const hall = this.hall ?? this.build(() => new Hall(this.mark))
    this.hall = null
    return hall
  }

  takeHill(): Promise<Hill> {
    const hill = this.hill ?? this.build(() => new Hill(TIRED_YES[lang]))
    this.hill = null
    return hill
  }

  takeCat(): Promise<CatBody> {
    const isLight = matchMedia("(pointer: coarse)").matches || innerWidth < 700
    this.cat ??= CatBody.grow(breathe, isLight)
    return this.cat
  }

  /** The cat has been in both places since the beginning. It only has to be looked at. */
  async seatCat(place: Hall | Hill): Promise<CatBody> {
    const body = await this.takeCat()
    if (body.group.parent !== place.scene) {
      place.scene.add(body.group)
      body.group.visible = false
      await this.stage.prepare(place)
      body.group.visible = true
      this.stage.warm(place)
      body.group.visible = false
    }
    return body
  }

  private drawStamp(): HTMLCanvasElement {
    const scene = new THREE.Scene()
    const sun = new THREE.DirectionalLight(0xffffff, 2.6)
    sun.position.set(-3, 5, 4)
    scene.add(createStamp(), sun, new THREE.AmbientLight(0xffffff, 0.9))
    const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 50)
    camera.position.set(0, 3.4, 9.4)
    camera.lookAt(0, 1.3, 0)
    return this.stage.cutOut(scene, camera, 420, 420)
  }
}

