using UnityEngine;

/// <summary>
/// Synthesised looping sound, made in code with no audio files: an engine hum whose pitch follows speed,
/// a rushing layer while boosting, and steady rain. Needs an AudioSource on the same object; it plays a silent clip of its own.
/// The sound is generated on Unity's audio thread, so values from the game are copied into plain fields each frame.
/// </summary>
[RequireComponent(typeof(AudioSource))]
public class GameAudio : MonoBehaviour
{
    /// <summary>The player's car.</summary>
    public CarController Car;

    /// <summary>Overall volume (0..1).</summary>
    [Range(0f, 1f)] public float MasterVolume = 0.6f;

    /// <summary>Engine pitch at rest and at top speed (Hz).</summary>
    public Vector2 EnginePitch = new Vector2(48f, 170f);

    /// <summary>Engine loudness at rest and at full throttle.</summary>
    public Vector2 EngineVolume = new Vector2(0.05f, 0.11f);

    /// <summary>Rain loudness.</summary>
    public float RainVolume = 0.045f;

    /// <summary>Boost rush loudness.</summary>
    public float BoostVolume = 0.07f;

    // Written on the main thread, read on the audio thread.
    private volatile float _speedFraction;
    private volatile float _throttle;
    private volatile float _boost;
    private volatile float _master;

    private int _sampleRate;
    private double _phase;
    private float _engineFrequency;
    private float _rainLow;
    private float _boostLow;
    private float _boostLevel;
    private uint _noiseState = 22222u;

    private void Awake()
    {
        _sampleRate = AudioSettings.outputSampleRate;
        _engineFrequency = EnginePitch.x;
        AudioSource source = GetComponent<AudioSource>();
        // A silent looping clip keeps the source playing, so Unity keeps calling OnAudioFilterRead, which writes the real sound.
        source.clip = AudioClip.Create("Silence", _sampleRate, 1, _sampleRate, false);
        source.loop = true;
        source.spatialBlend = 0f;
        source.Play();
    }

    private void Update()
    {
        if (Car == null) return;
        _speedFraction = Mathf.Clamp01(Car.SpeedMetersPerSecond / (Car.Tuning.TopSpeed * Car.Tuning.BoostTopSpeedMultiplier));
        _throttle = Mathf.Abs(Car.Throttle);
        _boost = Car.IsBoosting ? 1f : 0f;
        _master = MasterVolume;
    }

    private float Noise()
    {
        // Xorshift: cheap and safe to call off the main thread (UnityEngine.Random is main-thread only).
        _noiseState ^= _noiseState << 13;
        _noiseState ^= _noiseState >> 17;
        _noiseState ^= _noiseState << 5;
        return (_noiseState & 0xFFFFFF) / 8388608f - 1f;
    }

    private void OnAudioFilterRead(float[] data, int channels)
    {
        if (_sampleRate <= 0) return;
        float targetFrequency = Mathf.Lerp(EnginePitch.x, EnginePitch.y, _speedFraction) + _boost * 25f;
        float engineGain = Mathf.Lerp(EngineVolume.x, EngineVolume.y, _throttle) * _master;
        float rainGain = RainVolume * _master;
        float boostTarget = _boost * BoostVolume * _master;
        double step = 1.0 / _sampleRate;

        for (int i = 0; i < data.Length; i += channels)
        {
            _engineFrequency += (targetFrequency - _engineFrequency) * 0.0005f;
            _phase += _engineFrequency * step;
            if (_phase > 1.0) _phase -= 1.0;
            float p = (float)_phase * 2f * Mathf.PI;
            // A few harmonics give a growly engine tone; the third harmonic wobbles slightly for texture.
            float engine = Mathf.Sin(p) * 0.6f + Mathf.Sin(2f * p) * 0.3f + Mathf.Sin(3f * p + Mathf.Sin(p * 0.5f)) * 0.2f;

            float white = Noise();
            _rainLow += (white - _rainLow) * 0.35f;
            float rain = (white - _rainLow) * 0.6f + _rainLow * 0.4f;

            _boostLevel += (boostTarget - _boostLevel) * 0.0008f;
            _boostLow += (white - _boostLow) * 0.08f;

            float sample = engine * engineGain + rain * rainGain + _boostLow * _boostLevel * 3f;
            for (int c = 0; c < channels; c++)
            {
                data[i + c] += sample;
            }
        }
    }
}
