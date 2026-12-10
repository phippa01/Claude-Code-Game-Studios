using UnityEngine;

/// <summary>
/// Holographic billboard and statue behaviour (Story 005): scrolling image, random flicker and optional spin.
/// Works on URP Lit materials with an emission map; each hologram gets its own material copy at runtime.
/// </summary>
public class Hologram : MonoBehaviour
{
    /// <summary>Image scroll speed in UV units per second.</summary>
    public Vector2 ScrollSpeed = new Vector2(0f, 0.05f);

    /// <summary>Average flickers per second.</summary>
    public float FlickerRate = 0.4f;

    /// <summary>Spin speed around the vertical axis (degrees per second); 0 = no spin.</summary>
    public float SpinSpeed;

    /// <summary>Gentle brightness pulse amount (0..1).</summary>
    public float Pulse = 0.15f;

    private Renderer _renderer;
    private Material _material;
    private Color _baseEmission;
    private float _flickerUntil;
    private float _phase;

    private void Awake()
    {
        _renderer = GetComponent<Renderer>();
        if (_renderer != null)
        {
            _material = _renderer.material;
            _baseEmission = _material.GetColor("_EmissionColor");
        }
        _phase = Random.value * 10f;
    }

    private void Update()
    {
        if (SpinSpeed != 0f)
        {
            transform.Rotate(0f, SpinSpeed * Time.deltaTime, 0f, Space.World);
        }
        if (_material == null) return;

        if (ScrollSpeed != Vector2.zero)
        {
            _material.mainTextureOffset += ScrollSpeed * Time.deltaTime;
        }

        if (Time.time > _flickerUntil && Random.value < FlickerRate * Time.deltaTime)
        {
            _flickerUntil = Time.time + Random.Range(0.04f, 0.14f);
        }
        float brightness = Time.time < _flickerUntil ? Random.Range(0.15f, 0.5f) : 1f - Pulse + Pulse * Mathf.Sin((Time.time + _phase) * 2.2f);
        _material.SetColor("_EmissionColor", _baseEmission * brightness);
    }
}
