using UnityEngine;

/// <summary>
/// One-shot sound effects, synthesised into AudioClips at start (no audio files): delivery chime, new-job blip,
/// crash thud, near-miss whoosh, low-time tick and shift-over tone. Listens to the shift, crash and near-miss events.
/// </summary>
[RequireComponent(typeof(AudioSource))]
public class SfxPlayer : MonoBehaviour
{
    /// <summary>The shift to listen to.</summary>
    public ShiftManager Shift;

    /// <summary>Crash impacts.</summary>
    public CrashDetector Crashes;

    /// <summary>Near-misses.</summary>
    public NearMissDetector NearMisses;

    /// <summary>Effects volume (0..1).</summary>
    [Range(0f, 1f)] public float Volume = 0.8f;

    private const int Rate = 44100;
    private AudioSource _source;
    private AudioClip _chime, _blip, _crash, _whoosh, _tick, _over;
    private int _lastTickSecond = -1;
    private uint _noiseState = 12345u;

    private void Awake()
    {
        _source = GetComponent<AudioSource>();
        _source.playOnAwake = false;
        _source.spatialBlend = 0f;
        _chime = MakeChime();
        _blip = MakeTone("Blip", 0.09f, 660f, 990f, 0.25f);
        _crash = MakeCrash();
        _whoosh = MakeWhoosh();
        _tick = MakeTone("Tick", 0.05f, 1400f, 1400f, 0.3f);
        _over = MakeTone("ShiftOver", 0.9f, 440f, 110f, 0.35f);
    }

    private void OnEnable()
    {
        if (Shift != null)
        {
            Shift.DeliveryCompleted += OnDelivered;
            Shift.JobAssigned += OnJob;
            Shift.ShiftEnded += OnShiftEnded;
        }
        if (Crashes != null) Crashes.Impact += OnImpact;
        if (NearMisses != null) NearMisses.NearMiss += OnNearMiss;
    }

    private void OnDisable()
    {
        if (Shift != null)
        {
            Shift.DeliveryCompleted -= OnDelivered;
            Shift.JobAssigned -= OnJob;
            Shift.ShiftEnded -= OnShiftEnded;
        }
        if (Crashes != null) Crashes.Impact -= OnImpact;
        if (NearMisses != null) NearMisses.NearMiss -= OnNearMiss;
    }

    private void Update()
    {
        if (Shift == null || Shift.State != ShiftManager.ShiftState.Running) return;
        if (Shift.TimeLeft > Shift.Tuning.LowTimeWarningSeconds) return;
        int second = Mathf.CeilToInt(Shift.TimeLeft);
        if (second != _lastTickSecond)
        {
            _lastTickSecond = second;
            Play(_tick, 0.7f);
        }
    }

    private void OnDelivered(float bonus) => Play(_chime, 1f);
    private void OnJob() => Play(_blip, 0.5f);
    private void OnShiftEnded() => Play(_over, 1f);
    private void OnNearMiss() => Play(_whoosh, 0.9f);
    private void OnImpact(float strength) => Play(_crash, Mathf.Lerp(0.25f, 1f, strength));

    private void Play(AudioClip clip, float volume)
    {
        if (clip != null) _source.PlayOneShot(clip, volume * Volume);
    }

    private float Noise()
    {
        _noiseState ^= _noiseState << 13;
        _noiseState ^= _noiseState >> 17;
        _noiseState ^= _noiseState << 5;
        return (_noiseState & 0xFFFFFF) / 8388608f - 1f;
    }

    private static AudioClip Build(string name, float[] samples)
    {
        AudioClip clip = AudioClip.Create(name, samples.Length, 1, Rate, false);
        clip.SetData(samples, 0);
        return clip;
    }

    // Rising two-note arpeggio with a soft bell decay.
    private static AudioClip MakeChime()
    {
        float duration = 0.55f;
        float[] s = new float[(int)(Rate * duration)];
        float[] notes = { 880f, 1318.5f, 1760f };
        for (int i = 0; i < s.Length; i++)
        {
            float t = i / (float)Rate;
            float v = 0f;
            for (int n = 0; n < notes.Length; n++)
            {
                float start = n * 0.07f;
                if (t < start) continue;
                float local = t - start;
                v += Mathf.Sin(2f * Mathf.PI * notes[n] * local) * Mathf.Exp(-local * 6f) * 0.3f;
            }
            s[i] = v;
        }
        return Build("Chime", s);
    }

    // Sine sweep from one pitch to another with a short fade.
    private static AudioClip MakeTone(string name, float duration, float fromHz, float toHz, float gain)
    {
        float[] s = new float[(int)(Rate * duration)];
        double phase = 0;
        for (int i = 0; i < s.Length; i++)
        {
            float k = i / (float)s.Length;
            float f = Mathf.Lerp(fromHz, toHz, k);
            phase += f / Rate;
            float envelope = Mathf.Min(1f, k * 40f) * (1f - k);
            s[i] = Mathf.Sin((float)(phase * 2.0 * Mathf.PI)) * envelope * gain;
        }
        return Build(name, s);
    }

    private AudioClip MakeCrash()
    {
        float duration = 0.45f;
        float[] s = new float[(int)(Rate * duration)];
        float low = 0f;
        for (int i = 0; i < s.Length; i++)
        {
            float t = i / (float)Rate;
            low += (Noise() - low) * 0.08f;
            float thump = Mathf.Sin(2f * Mathf.PI * 55f * t) * Mathf.Exp(-t * 12f);
            s[i] = (low * 2.2f * Mathf.Exp(-t * 9f) + thump * 0.7f) * 0.6f;
        }
        return Build("Crash", s);
    }

    private AudioClip MakeWhoosh()
    {
        float duration = 0.5f;
        float[] s = new float[(int)(Rate * duration)];
        float low = 0f;
        for (int i = 0; i < s.Length; i++)
        {
            float k = i / (float)s.Length;
            // Filter opens then closes: a pass-by "whoosh".
            float cutoff = 0.02f + 0.25f * Mathf.Sin(k * Mathf.PI);
            low += (Noise() - low) * cutoff;
            s[i] = low * Mathf.Sin(k * Mathf.PI) * 0.8f;
        }
        return Build("Whoosh", s);
    }
}
