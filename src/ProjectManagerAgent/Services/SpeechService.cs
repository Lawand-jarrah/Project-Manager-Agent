using OpenAI.Audio;

namespace ProjectManagerAgent.Services;

public record SpeechOptions(string Voice);

public class SpeechService
{
    private readonly AudioClient _transcriber;
    private readonly AudioClient _speaker;
    private readonly SpeechOptions _options;

    public SpeechService(AudioClient transcriber, AudioClient speaker, SpeechOptions options)
    {
        _transcriber = transcriber;
        _speaker = speaker;
        _options = options;
    }

    public async Task<string> TranscribeAsync(Stream audioStream, string fileName, CancellationToken ct)
    {
        var result = await _transcriber.TranscribeAudioAsync(audioStream, fileName, cancellationToken: ct);
        return result.Value.Text.Trim();
    }

    public async Task<byte[]> SynthesizeAsync(string text, CancellationToken ct)
    {
        var speechOptions = new SpeechGenerationOptions { ResponseFormat = GeneratedSpeechFormat.Mp3 };
        var result = await _speaker.GenerateSpeechAsync(text, new GeneratedSpeechVoice(_options.Voice), speechOptions, ct);
        return result.Value.ToArray();
    }
}