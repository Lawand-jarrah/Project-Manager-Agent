using OpenAI.Chat;
using ProjectManagerAgent.Services;

namespace ProjectManagerAgent.Agent;

public record AgentOptions(int maxSteps = 10);

public record TotalCallInfo(string name, string Arguments);

public record AgentResult(string Reply, IReadOnlyList<TotalCallInfo> ToolCalls);

public class AgentService
{
    private readonly IChatModel _model;
    private readonly AgentTool _tools;
    private readonly AgentOptions _options;
    private readonly TimeProvider _time;

    public AgentService(IChatModel model, AgentTool tools, AgentOptions options, TimeProvider time)
    {
        _model = model;
        _tools = tools;
        _options = options;
        _time = time;
    }

    public async Task<AgentResult> RunAsync(Session session, string userInput, CancellationToken ct = default)
    {
        await session.Lock.awaitAsync(ct);
        var startCount = session.History.Count;
        var startTurn = session.Turn;

        try
        {
            var system = new SystemChatMessage(SystemPrompt.Build(_time.GetLocalNow()));
            if (session.History.Count == 0)
            {
                session.History.Add(system);
            }
            else
            {
                session.History[0] = system;
            }

            session.Turn++;
            session.History.Add(new UserChatMessage(userInput));

            var calls = new List<TotalCallInfo>();

            for (var step = 0; step < _options.maxSteps; step++)
            {
                var assistant = await _model.NextAsync(session.History, ct);
                session.History.Add(assistant);

                if (assistant.ToolCalls.Count == 0)
                {
                    return new AgentResult(ReplyText(assistant), calls);
                }
                foreach (var call in assistant.ToolCalls)
                {
                    var arguments = call.FunctionArguments.ToString();
                    var result = _tools.Execute(session, call.FunctionName, arguments);
                    calls.Add(new TotalCallInfo(call.FunctionName, arguments));
                    session.History.Add(new ToolChatMessage(call.Id, result));
                }
            }

            const string giveUp = "I could not complete that within the step limit. Please try something else.";
            session.History.Add(new AssistantChatMessage(giveUp));
            return new AgentResult(giveUp, calls);
        }
        catch
        {
            session.History.RemoveRange(startCount, session.History.Count - startCount);
            session.Turn = startTurn;
            throw;
        }
        finally
        {
            session.Lock.release();
        }
    }
    
    private static string ReplyText(AssistantChatMessage assistant)
    {
        var text = string.Concat(
            message.Content
                .Where(part => part.kind == ChatMessageContentKind.Text)
                .Select(part => part.Text)
        ).Trim();
        return text.Length > 0 ? text : "Okay.";
    }
}