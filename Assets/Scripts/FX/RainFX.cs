using UnityEngine;

/// <summary>
/// Light rain around the camera (Story 005). Sets up its particle system at start (fewer drops on mobile)
/// and keeps the emitter above and ahead of the camera; drops fall in world space.
/// </summary>
[RequireComponent(typeof(ParticleSystem))]
public class RainFX : MonoBehaviour
{
    /// <summary>The camera the rain follows.</summary>
    public Transform Follow;

    /// <summary>Drops per second on PC.</summary>
    public float DropsPerSecond = 2600f;

    /// <summary>Drops per second on mobile.</summary>
    public float MobileDropsPerSecond = 700f;

    /// <summary>Fall speed (m/s).</summary>
    public float FallSpeed = 30f;

    /// <summary>Sideways wind (m/s).</summary>
    public Vector2 Wind = new Vector2(-2.5f, 1f);

    /// <summary>Size of the rain box around the camera (m).</summary>
    public Vector3 Area = new Vector3(70f, 1f, 70f);

    /// <summary>Emitter height above the camera (m).</summary>
    public float Height = 16f;

    private void Start()
    {
        bool mobile = Application.isMobilePlatform;
        ParticleSystem ps = GetComponent<ParticleSystem>();
        ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);

        ParticleSystem.MainModule main = ps.main;
        main.loop = true;
        main.startLifetime = (Height + 6f) / FallSpeed;
        main.startSpeed = 0f;
        main.startSize = 0.035f;
        main.startColor = new Color(0.75f, 0.85f, 1f, 0.45f);
        main.simulationSpace = ParticleSystemSimulationSpace.World;
        main.maxParticles = mobile ? 1500 : 5000;
        main.gravityModifier = 0f;

        ParticleSystem.EmissionModule emission = ps.emission;
        emission.enabled = true;
        emission.rateOverTime = mobile ? MobileDropsPerSecond : DropsPerSecond;

        ParticleSystem.ShapeModule shape = ps.shape;
        shape.enabled = true;
        shape.shapeType = ParticleSystemShapeType.Box;
        shape.scale = Area;

        ParticleSystem.VelocityOverLifetimeModule velocity = ps.velocityOverLifetime;
        velocity.enabled = true;
        velocity.space = ParticleSystemSimulationSpace.World;
        velocity.x = new ParticleSystem.MinMaxCurve(Wind.x);
        velocity.y = new ParticleSystem.MinMaxCurve(-FallSpeed);
        velocity.z = new ParticleSystem.MinMaxCurve(Wind.y);

        ParticleSystemRenderer psRenderer = GetComponent<ParticleSystemRenderer>();
        psRenderer.renderMode = ParticleSystemRenderMode.Stretch;
        psRenderer.velocityScale = 0.035f;
        psRenderer.lengthScale = 1f;
        psRenderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        psRenderer.receiveShadows = false;

        ps.Play();
    }

    private void LateUpdate()
    {
        if (Follow == null) return;
        Vector3 ahead = Follow.forward;
        ahead.y = 0f;
        transform.SetPositionAndRotation(Follow.position + Vector3.up * Height + ahead.normalized * 12f, Quaternion.identity);
    }
}
