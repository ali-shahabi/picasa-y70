import assert from "node:assert/strict";
import test from "node:test";
import { Box3, Quaternion, Raycaster, Vector3 } from "three";
import { createChair } from "../chair.js";

const bounds = (object) => new Box3().setFromObject(object, true);

test("the inner tablet guard is slim and the stowed writing surface fits beside it", () => {
  const { chair, applyPose, roll } = createChair();
  applyPose(0);
  chair.updateMatrixWorld(true);
  const guard = bounds(chair.getObjectByName("Inner recessed tablet guard"));
  const tablet = bounds(roll.getObjectByName("Rounded beech writing tablet"));
  assert.ok(guard.max.x - guard.min.x <= .0101, "the inner fabric guard must be at most 10 mm thick");
  assert.ok(guard.min.x - tablet.max.x >= .001, "the folded board must clear the inner guard");
});

test("the hinge is recessed below the armrest and the shorter link stows the tablet higher", () => {
  const { chair, carrier, roll, applyPose } = createChair();
  const pin = carrier.getWorldPosition(new Vector3());
  chair.updateMatrixWorld(true);
  const armrest = chair.getObjectByName("Shaped beech armrest -1");
  const ray = new Raycaster(pin.clone().add(new Vector3(0, -.1, 0)), new Vector3(0, 1, 0));
  const [underside] = ray.intersectObject(armrest);
  const clearance = underside.point.y - pin.y;
  assert.ok(clearance >= .008 && clearance <= .012, `hinge axis clearance: ${clearance * 1000} mm`);
  assert.ok(bounds(roll.getObjectByName("Rounded beech writing tablet")).min.y >= .160);
  applyPose(.60);
  chair.updateMatrixWorld(true);
  const shaft = bounds(chair.getObjectByName("Satin silver support arm"));
  assert.ok(shaft.max.z - shaft.min.z <= .040, "the silver shaft must be shorter than 40 mm");
  const supportEnd = shaft.getCenter(new Vector3());
  supportEnd.z = shaft.max.z;
  assert.ok(Math.abs(supportEnd.distanceTo(pin) - .050) < .001, "the support must be 50 mm from pivot to plate");
});

test("the silver arm and tablet rotate as one rigid assembly about a fixed inner hinge", () => {
  const { chair, applyPose, carrier, roll } = createChair();
  const arm = chair.getObjectByName("Satin silver support arm");
  applyPose(.44);
  const innerPin = carrier.getWorldPosition(new Vector3());
  const outerPin = roll.getWorldPosition(new Vector3());
  const armScale = arm.getWorldScale(new Vector3());
  for (const progress of [.33, .22, .11, 0]) {
    applyPose(progress);
    const pin = carrier.getWorldPosition(new Vector3());
    assert.ok(pin.distanceTo(innerPin) < 1e-8, "the hinge axis must stay fixed inside the panel");
    const radius = roll.getWorldPosition(new Vector3()).sub(pin);
    assert.ok(Math.abs(radius.length() - outerPin.distanceTo(innerPin)) < 1e-8,
      "the exposed hinge must follow a circular arc");
    assert.ok(arm.getWorldScale(new Vector3()).distanceTo(armScale) < 1e-8, "the support arm must keep its length");
  }
  const tablet = roll.getObjectByName("Rounded beech writing tablet");
  const armToTablet = () => arm.getWorldQuaternion(new Quaternion()).invert()
    .multiply(tablet.getWorldQuaternion(new Quaternion()));
  applyPose(.44);
  const uprightConnection = armToTablet();
  applyPose(.60);
  assert.ok(armToTablet().angleTo(uprightConnection) < 1e-7, "the arm and the tablet must also roll together");
});

test("the seat and tablet move in separate stages and retain their published open envelope", () => {
  const { chair, applyPose, seat, carrier, roll } = createChair();
  const seatAngle = seat.rotation.x;
  assert.ok(Math.abs(carrier.rotation.x - 8 * Math.PI / 9) < 1e-8, "the second hinge must start at 160 degrees");
  const lockedHinge = roll.quaternion.clone();
  applyPose(.32);
  assert.ok(lockedHinge.angleTo(roll.quaternion) < 1e-8, "the outer hinge must stay locked while the carrier moves");
  for (const progress of [0, .1, .2, .3, .44]) {
    applyPose(progress);
    chair.updateMatrixWorld(true);
    const tabletFace = new Vector3(0, 1, 0).applyQuaternion(roll.getWorldQuaternion(roll.quaternion.clone()));
    assert.ok(Math.abs(tabletFace.y) < 1e-8, "the board remains in a vertical plane during stow and extraction");
  }
  applyPose(.44);
  assert.equal(seat.rotation.x, seatAngle);
  assert.ok(Math.abs(carrier.rotation.x) < 1e-8, "the second hinge must finish its full 160-degree travel before the outer hinge moves");
  const face = new Vector3(0, 1, 0).applyQuaternion(roll.quaternion);
  const longEdge = new Vector3(1, 0, 0).applyQuaternion(roll.quaternion);
  assert.ok(face.x < -.999, "the upright wood face must point outward, with screws toward the seat");
  assert.ok(longEdge.y > .999, "the long edge of the upright tablet must point up");
  const deployedPivot = roll.getWorldPosition(new Vector3());
  applyPose(.52);
  assert.ok(roll.getWorldPosition(new Vector3()).distanceTo(deployedPivot) < 1e-8,
    "the outer pin must stay fixed during rotation on the outer hinge");
  assert.ok(Math.abs(carrier.rotation.x) < 1e-8, "the second hinge must stay locked while the first rotates");
  const hingeAxis = new Vector3(0, 0, 1).applyQuaternion(roll.quaternion);
  assert.ok(hingeAxis.z > .999, "the board must rotate directly around the fore–aft silver shaft");
  applyPose(.60);
  assert.equal(seat.rotation.x, seatAngle);
  assert.ok(Math.abs(carrier.rotation.x) < 1e-8 && Math.abs(roll.rotation.z) < 1e-8);
  applyPose(1);
  chair.updateMatrixWorld(true);
  assert.ok(Math.abs(seat.rotation.x) < 1e-8);
  const envelope = bounds(chair);
  assert.ok(Math.abs(envelope.max.y - .970) < .001);
  assert.ok(Math.abs(envelope.max.z - envelope.min.z - .860) < .001);
  assert.ok(Math.abs(bounds(seat.getObjectByName("Sculpted seat cushion")).max.y - .440) < .001);
  assert.ok(Math.abs(bounds(roll.getObjectByName("Rounded beech writing tablet")).max.y - .650) < .001);
});
