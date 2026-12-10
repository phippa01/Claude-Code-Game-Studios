using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

/// <summary>
/// Camera feel effects (Story 005): screen shake on impacts, a light rumble while boosting, and a boost "warp"
/// (chromatic aberration and lens distortion) driven through the global post-processing volume.
/// Runs after ChaseCamera so the shake is added on top of the follow position.
/// </summary>
[DefaultExecutionOrder(100)]
public class CameraFX : MonoBehaviour
{
    /// <summary>The player's car.</summary>
    public CarController Car;

    /// <summary>Impact source for shakes.</summary>
    public CrashDetector Crashes;

    /// <summary>The global post-processing volume.</summary>
    public Volume PostVolume;

    /// <summary>Largest shake offset (m) at full trauma.</summary>
    public float MaxShake = 0.45f;

    /// <summary>Trauma lost per second.</summary>
    public float TraumaDecay = 1.6f;

    /// <summary>Constant trauma while boosting (0..1).</summary>
    public float BoostRumble = 0.12f;

    /// <summary>Chromatic aberration at rest and at full boost.</summary>
    public Vector2 AberrationRange = new Vector2(0.06f, 0.65f);

    /// <summary>Lens distortion at full boost (negative = barrel).</summary>
    public float BoostDistortion = -0.22f;

    private float _trauma;
    private float _boostBlend;
    private ChromaticAberration _aberration;
    private LensDistortion _distortion;
    private bool _lowEffects;

    private void Start()
    {
        _lowEffects = Application.isMobilePlatform;
        if (Crashes != null) Crashes.Impact += OnImpact;
        if (PostVolume != null && !_lowEffects)
        {
            // .profile makes a runtime copy, so the saved asset is never changed by play.
            VolumeProfile profile = PostVolume.profile;
            profile.TryGet(out _aberration);
            profile.TryGet(out _distortion);
        }
    }

    private void OnDestroy()
    {
        if (Crashes != null) Crashes.Impact -= OnImpact;
    }

    private void OnImpact(float strength)
    {
        _trauma = Mathf.Clamp01(_trauma + strength * 0.8f);
    }

    private void LateUpdate()
    {
        float dt = Time.deltaTime;
        _trauma = Mathf.Max(0f, _trauma - TraumaDecay * dt);
        float shake = Mathf.Max(_trauma, Car.IsBoosting ? BoostRumble : 0f);
        shake *= shake;
        if (shake > 0f)
        {
            float time = Time.time * 25f;
            Vector3 offset = new Vector3(Mathf.PerlinNoise(time, 0.1f) - 0.5f, Mathf.PerlinNoise(0.2f, time) - 0.5f, 0f) * 2f * MaxShake * shake;
            transform.position += transform.rotation * offset;
        }

        _boostBlend = Mathf.MoveTowards(_boostBlend, Car.IsBoosting ? 1f : 0f, dt * 3f);
        if (_aberration != null)
        {
            _aberration.intensity.Override(Mathf.Lerp(AberrationRange.x, AberrationRange.y, _boostBlend));
        }
        if (_distortion != null)
        {
            _distortion.intensity.Override(BoostDistortion * _boostBlend);
        }
    }
}
