using OpenAI.Chat;
using ProjectManagerAgent.Agent;
using ProjectManagerAgent.Services;

namespace ProjectManagerAgent.Tests;

public class FakeChatModel : IChatModel
{
    private readonly Queue<Func<AssistantChatMessage>> _script = new();
    public int Calls { get; private set; }
    public FakeChatModel Says(string text)
    {
        _script.Enqueue(() => new AssistantChatMessage(text));
        return this;
    }

    public FakeChatModel Calls_(string tool, string arguments)
    {
        _script.Enqueue(() => new AssistantChatMessage(new[] { ChatToolCall.CreateFunctionToolCall("call_" + Guid.NewGuid().ToString("N"), tool, BinaryData.FromString(arguments)) }));
        return this;
    }
    public FakeChatModel Fails()
    {
        _script.Enqueue(() => throw new HttpRequestException("Network down..."));
        return this;
    }

    public Task<AssistantChatMessage> NextAsync(IReadOnlyList<ChatMessage> messages, CancellationToken ct)
    {
        Calls++;
        return Task.FromResult(_script.Dequeue()());
    }
}

public class AgentServiceTests
{
    private readonly TaskStore _store = new(null, new FixedTime());
    private readonly Session _session = new("test");
    private AgentService NewAgent(FakeChatModel model, int maxSteps = 10)
    {
        var tools = new AgentTools(_store, new FixedTime());
        return new AgentService(model, tools, new AgentOptions(maxSteps), new FixedTime());
    }

    [Fact]
    public async Task A_tool_call_is_run_and_the_final_answer_is_returned()
    {
        var model = new FakeChatModel()
            .Calls_("create_task", """{"name": "Buy milk."}""")
            .Says("Added Buy milk.");

        var result = await NewAgent(model).RunAsync(_session, "add buy milk");

        Assert.Equal("Added Buy milk.", result.Reply);
        Assert.Equal("create_task", result.ToolCalls.Single().Name);
        Assert.Equal("Buy milk.", _store.All().Single().Name);
    }

    [Fact]
    public async Task The_history_keeps_the_order_system_user_assistant_tool_assistant()
    {
        var model = new FakeChatModel()
            .Calls_("list_tasks", "{}")
            .Says("Nothing yet.");

        await NewAgent(model).RunAsync(_session, "what do I have?");

        Assert.Collection(_session.History,
            m => Assert.IsType<SystemChatMessage>(m),
            m => Assert.IsType<UserChatMessage>(m),
            m => Assert.IsType<AssistantChatMessage>(m),
            m => Assert.IsType<ToolChatMessage>(m),
            m => Assert.IsType<AssistantChatMessage>(m));
    }

    [Fact]
    public async Task The_system_prompt_contains_todays_date()
    {
        var model = new FakeChatModel().Says("Hi.");

        await NewAgent(model).RunAsync(_session, "hello...");
        var system = (SystemChatMessage)_session.History[0];
        Assert.Contains("2026-10-31", system.Content[0].Text);
        Assert.Contains("Saturday", system.Content[0].Text);
    }

    [Fact]
    public async Task The_agent_gives_up_after_the_step_limit()
    {
        var model = new FakeChatModel();
        for (var i = 0; i < 5; i++)
        {
            model.Calls_("list_tasks", "{}");
        }

        var result = await NewAgent(model, maxSteps: 3).RunAsync(_session, "loop forever");

        Assert.Equal(3, model.Calls);
        Assert.Equal(3, result.ToolCalls.Count);
        Assert.Contains("step limit", result.Reply);
    }

    [Fact]
    public async Task A_failed_request_leaves_the_history_unchanged()
    {
        var model = new FakeChatModel()
            .Says("First answer.")
            .Fails();
        var agent = NewAgent(model);

        await agent.RunAsync(_session, "one");
        var countAfterFirst = _session.History.Count;
        var turnAfterFirst = _session.Turn;

        await Assert.ThrowsAsync<HttpRequestException>(() => agent.RunAsync(_session, "two"));

        Assert.Equal(countAfterFirst, _session.History.Count);
        Assert.Equal(turnAfterFirst, _session.Turn);
    }

    [Fact]
    public async Task A_second_message_continues_the_same_conversation()
    {
        var model = new FakeChatModel().Says("one").Says("Two.");
        var agent = NewAgent(model);

        await agent.RunAsync(_session, "first");
        await agent.RunAsync(_session, "second");

        Assert.Equal(5, _session.History.Count);
        Assert.Equal(2, _session.Turn);
    }

    [Fact]
    public async Task Deleting_needs_the_user_to_confirm_in_a_second_message()
    {
        _store.Create("Report", null, null, null, null);
        var model = new FakeChatModel()
            .Calls_("delete_task", """{"name":"Report", "confirmed": true}""")
            .Says("should I delete Report?")
            .Calls_("delete_task", """{"name":"Report", "confirmed":true}""")
            .Says("Deleted.");
        var agent = NewAgent(model);

        await agent.RunAsync(_session, "delete the report");
        Assert.Single(_store.All());

        await agent.RunAsync(_session, "yes");
        Assert.Empty(_store.All());
    }
}