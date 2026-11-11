namespace ProjectManagerAgent.Services;

public static class DotEnv
{
    public static void Load(string startFolder)
    {
        var folder = new DirectoryInfo(startFolder);
        while (folder != null)
        {
            var path = Path.Combine(folder.FullName, ".env");
            if (File.Exists(path))
            {
                LoadFile(path);
                return;
            }
            folder = folder.Parent;
        }
    }

    private static void LoadFile(string path)
    {
        foreach (var rawLine in File.ReadAllLines(path))
        {
            var line = rawLine.Trim();
            if (line.Length == 0 || line.StartsWith("#"))
            {
                continue;
            }
            var seperator = line.IndexOf("=");
            if (seperator <= 0)
            {
                continue;
            }
            var key = line[..seperator].Trim();
            var value = line[(seperator + 1)..].Trim().Trim('"','\'');
            
            if (Environment.GetEnvironmentVariable(key) == null)
            {
                Environment.SetEnvironmentVariable(key, value);
            }
        }
    }
}