using OpenAI.Chat;

namespace ProjectManagerAgent.Agent;

public interface IChatModel
{
    Task<AssistantChatMessage> NextAsync(IReadOnlyList<ChatMessage> messages, CancellationToken ct);
}

public class OpenAiChatModel : IChatModel
{
    private readonly ChatClient _client;
    private readonly ChatCompletionOptions _options = new();
    public OpenAiChatModel(ChatClient client, string reasoningEffort)
    {
        _client = client;
        foreach (var tool in AgentTools.Definitions)
        {
            _options.Tools.Add(tool);
        }

        if (!string.IsNullOrWhiteSpace(reasoningEffort))
        {
#pragma warning disable OPENAI001
            _options.ReasoningEffortLevel = new ChatReasoningEffortLevel(reasoningEffort);
#pragma warning restore OPENAI001
        }
    }

    public async Task<AssistantChatMessage> NextAsync(IReadOnlyList<ChatMessage> messages, CancellationToken ct)
    {
        ChatCompletion completion = await _client.CompleteChatAsync(messages, _options, ct);
        return new AssistantChatMessage(completion);
    }
}