const llm = require("../src/modules/ai/ai.llm");

describe("AI assistant (Claude layer)", () => {
  afterEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
    jest.restoreAllMocks();
  });

  test("is optional: without a key it answers nothing and the rule engine is used", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    expect(llm.available()).toBe(false);
    expect(await llm.answer({ message: "hi", history: [], services: [], categories: [] })).toBeNull();
  });

  test("chat history becomes valid alternating turns, ending before the new question", () => {
    const msgs = llm.historyMessages([
      { sender: "ai", text: "Welcome!" },              // leading assistant turn dropped
      { sender: "user", text: "I need a cook" },
      { sender: "user", text: "for tonight" },         // merged with the previous user turn
      { sender: "ai", text: "Here are cooks..." },
      { sender: "user", text: "cheaper ones?" }        // the current question: sent separately
    ]);
    expect(msgs.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(msgs[0].content).toBe("I need a cook\nfor tonight");
  });

  test("catalog context carries only real listing facts (price, rating, area)", () => {
    const block = llm.catalogBlock([
      { service_name: "Deep cleaning", price: 499, duration_minutes: 120, location: "Kottayam", avg_rating: 4.8, review_count: 12,
        service_categories: { category_name: "Cleaning" }, provider_name: "Asha" }
    ], [{ category_name: "Cleaning" }]);
    expect(block).toContain('"Deep cleaning" | Cleaning | ₹499 | 120 min | Kottayam | 4.8★ (12 reviews) | by Asha');
    expect(block).toContain("CATEGORIES: Cleaning");
  });

  test("system prompt keeps the assistant grounded and on-topic", () => {
    expect(llm.SYSTEM).toMatch(/Never invent a provider, price/);
    expect(llm.SYSTEM).toMatch(/only help with SkillNest/);
    expect(llm.SYSTEM).toMatch(/full automatic refund/);
    expect(llm.MODEL).toBe("claude-opus-5-5");
  });

  test("API failures fall back to the rule engine instead of erroring", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "busy" } }), { status: 529, headers: { "content-type": "application/json" } }));
    jest.spyOn(console, "error").mockImplementation(() => {});
    const out = await llm.answer({ message: "hi", history: [], services: [], categories: [] });
    expect(out).toBeNull();
  });
});
