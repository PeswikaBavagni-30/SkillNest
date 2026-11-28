const { assertTransition, actorFor, CANCELLABLE_STATUSES, ACTIVE_STATUSES } = require("../src/modules/bookings/bookingLifecycle");

const expectStatus = (fn, status) => {
  let error = null;
  try {
    fn();
  } catch (e) {
    error = e;
  }
  expect(error).not.toBeNull();
  expect(error.status).toBe(status);
};

describe("booking state machine", () => {
  test("happy path transitions are allowed for the right actor", () => {
    expect(() => assertTransition("pending", "accepted", "provider")).not.toThrow();
    expect(() => assertTransition("accepted", "confirmed", "system")).not.toThrow();
    expect(() => assertTransition("confirmed", "completed", "provider")).not.toThrow();
  });

  test("nobody can confirm a booking by hand: only a successful payment does", () => {
    expectStatus(() => assertTransition("accepted", "confirmed", "provider"), 403);
    expectStatus(() => assertTransition("accepted", "confirmed", "admin"), 403);
  });

  test("unpaid bookings cannot be completed", () => {
    expectStatus(() => assertTransition("accepted", "completed", "provider"), 409);
  });

  test("customers cannot accept their own booking", () => {
    expectStatus(() => assertTransition("pending", "accepted", "customer"), 403);
  });

  test("terminal states stay terminal", () => {
    for (const from of ["completed", "rejected", "cancelled"]) {
      expectStatus(() => assertTransition(from, "pending", "admin"), 409);
    }
  });

  test("unknown status is a 400, same status a 409", () => {
    expectStatus(() => assertTransition("pending", "teleported", "admin"), 400);
    expectStatus(() => assertTransition("pending", "pending", "admin"), 409);
  });

  test("actor resolution", () => {
    const booking = { customer_id: "c1", provider_id: "p1" };
    expect(actorFor(booking, { id: "c1" })).toBe("customer");
    expect(actorFor(booking, { id: "p1" })).toBe("provider");
    expect(actorFor(booking, { id: "x", role: "admin" })).toBe("admin");
    expect(actorFor(booking, { id: "x", role: "CUSTOMER" })).toBeNull();
    expect(actorFor({ customer_id: "c1", services: { provider_id: "p2" } }, { id: "p2" })).toBe("provider");
  });

  test("slot-holding and cancellable status sets", () => {
    expect(ACTIVE_STATUSES).toEqual(["pending", "accepted", "confirmed"]);
    expect([...CANCELLABLE_STATUSES].sort()).toEqual(["accepted", "confirmed", "pending"]);
  });
});
