using UnityEngine;

/// <summary>
/// Makes the amber delivery beacon breathe (Story 005): the ground ring pulses in size and the light in brightness.
/// </summary>
public class BeaconPulse : MonoBehaviour
{
    /// <summary>Ground ring that grows and shrinks.</summary>
    public Transform Ring;

    /// <summary>Beacon light.</summary>
    public Light BeaconLight;

    /// <summary>Pulses per second.</summary>
    public float Speed = 1.4f;

    /// <summary>Ring scale change (fraction).</summary>
    public float RingAmount = 0.12f;

    private Vector3 _ringScale;
    private float _lightIntensity;

    private void Awake()
    {
        if (Ring != null) _ringScale = Ring.localScale;
        if (BeaconLight != null) _lightIntensity = BeaconLight.intensity;
    }

    private void Update()
    {
        float wave = Mathf.Sin(Time.time * Speed * 2f * Mathf.PI);
        if (Ring != null)
        {
            float s = 1f + wave * RingAmount;
            Ring.localScale = new Vector3(_ringScale.x * s, _ringScale.y, _ringScale.z * s);
        }
        if (BeaconLight != null)
        {
            BeaconLight.intensity = _lightIntensity * (0.8f + 0.2f * wave);
        }
    }
}
