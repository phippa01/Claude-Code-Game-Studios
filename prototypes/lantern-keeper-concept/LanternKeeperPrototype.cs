// PROTOTYPE - NOT FOR PRODUCTION
// Question: If the player carries a light through darkness that reveals hidden paths and
//           wakes plants, does exploring feel magical and rewarding on its own?
// Date: 2026-12-10
//
// How it works: drop this one file into the Assets folder of a Universal 3D (URP) project
// and press Play. It builds the whole scene by itself; there is nothing to set up.
// Controls: click (or tap) and hold where you want the lantern to go, or use WASD / arrows.

using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.EnhancedTouch;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using ETouch = UnityEngine.InputSystem.EnhancedTouch.Touch;

public class LanternKeeperPrototype : MonoBehaviour
{
    // ---------- Tuning knobs (change these in the Inspector while playing) ----------
    [Header("Lantern")]
    public float moveSpeed = 4.5f;          // metres per second
    public float stoneRevealRadius = 5.5f;  // how far the light reveals stepping stones
    public float plantWakeRadius = 3.5f;    // how close you must be to wake a plant
    public float lanternLightRange = 8f;
    public float lanternLightIntensity = 4f;

    [Header("Reveal feel")]
    public float revealSeconds = 0.9f;      // how long a stone or plant takes to appear
    public float stoneGlow = 0.6f;          // brightness of a revealed stone
    public float plantGlow = 3.0f;          // brightness of an awake plant (above 1 = bloom)
    public float sleepingPulse = 0.12f;     // faint pulse of a sleeping plant, the lure in the dark

    [Header("Atmosphere")]
    public float fogDensity = 0.045f;
    public float bloomIntensity = 1.6f;

    // ---------- Internals ----------
    const float ValleyHalfSize = 38f;
    static readonly Color FogColor = new Color(0.02f, 0.03f, 0.06f);
    static readonly Color[] PlantColors =
    {
        new Color(0.30f, 1.00f, 0.85f), // teal
        new Color(1.00f, 0.45f, 0.80f), // pink
        new Color(1.00f, 0.80f, 0.30f), // gold
        new Color(0.55f, 0.60f, 1.00f), // periwinkle
    };

    class Revealable
    {
        public Transform tf;
        public Material mat;
        public Vector3 fullScale;
        public Color glow;
        public float pulseOffset;
        public bool lit;
        public float progress;
        public bool isPlant;
    }

    readonly List<Revealable> _stones = new List<Revealable>();
    readonly List<Revealable> _plants = new List<Revealable>();
    readonly List<Vector3> _stonePositions = new List<Vector3>();
    Transform _lantern;
    Light _lanternLight;
    Camera _cam;
    Vector3 _target;
    float _startTime;
    int _plantsAwake;
    System.Random _rng;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        if (FindFirstObjectByType<LanternKeeperPrototype>() != null) return;
        new GameObject("LanternKeeperPrototype").AddComponent<LanternKeeperPrototype>();
    }

    void Awake()
    {
        EnhancedTouchSupport.Enable();
        _rng = new System.Random(7); // fixed seed: the same valley every run
        BuildAtmosphere();
        BuildGround();
        BuildPaths();
        BuildPlants();
        BuildTrees();
        BuildLantern();
        SetUpCamera();
        BuildGlowVolume();
        _target = _lantern.position;
        _startTime = Time.time;
        Debug.Log($"[Lantern] Prototype running. {_plants.Count} sleeping plants, {_stones.Count} hidden stones. " +
                  "Click/tap and hold to move, or WASD/arrows.");
    }

    // ---------- Scene building ----------

    void BuildAtmosphere()
    {
        // Dim any sunlight the template scene came with down to faint moonlight.
        foreach (var l in FindObjectsByType<Light>(FindObjectsSortMode.None))
        {
            if (l.type == LightType.Directional)
            {
                l.intensity = 0.04f;
                l.color = new Color(0.5f, 0.6f, 1f);
            }
        }
        RenderSettings.ambientMode = AmbientMode.Flat;
        RenderSettings.ambientLight = new Color(0.02f, 0.025f, 0.05f);
        RenderSettings.reflectionIntensity = 0.1f;
        RenderSettings.skybox = null;
        RenderSettings.fog = true;
        RenderSettings.fogMode = FogMode.ExponentialSquared;
        RenderSettings.fogColor = FogColor;
        RenderSettings.fogDensity = fogDensity;
    }

    void BuildGround()
    {
        var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
        ground.name = "Valley Floor";
        ground.transform.localScale = new Vector3(8f, 1f, 8f); // 80 x 80 metres
        ground.GetComponent<Renderer>().material.color = new Color(0.05f, 0.07f, 0.06f);
    }

    void BuildPaths()
    {
        // A trunk path from the start, splitting into three branches that each end in a grove.
        Vector3 trunkEnd = Walk(Vector3.zero, 0f, 12);
        Walk(trunkEnd, -1.2f, 14);
        Walk(trunkEnd, 0f, 14);
        Walk(trunkEnd, 1.2f, 14);
        Walk(_stonePositions[5], 2.2f, 9); // a short side path off the trunk

        foreach (var p in _stonePositions)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            go.name = "Stone";
            Destroy(go.GetComponent<Collider>());
            go.transform.position = p + Vector3.up * 0.05f;
            var r = new Revealable
            {
                tf = go.transform,
                mat = go.GetComponent<Renderer>().material,
                fullScale = new Vector3(1.1f, 0.06f, 1.1f),
                glow = new Color(0.35f, 0.55f, 1f),
            };
            r.mat.color = new Color(0.12f, 0.14f, 0.2f);
            r.mat.EnableKeyword("_EMISSION");
            r.mat.SetColor("_EmissionColor", Color.black);
            go.transform.localScale = Vector3.zero;
            _stones.Add(r);
        }
    }

    Vector3 Walk(Vector3 from, float heading, int steps)
    {
        Vector3 pos = from;
        for (int i = 0; i < steps; i++)
        {
            heading += ((float)_rng.NextDouble() - 0.5f) * 0.6f;
            pos += new Vector3(Mathf.Sin(heading), 0f, Mathf.Cos(heading)) * 1.7f;
            pos.x = Mathf.Clamp(pos.x, -ValleyHalfSize, ValleyHalfSize);
            pos.z = Mathf.Clamp(pos.z, -ValleyHalfSize, ValleyHalfSize);
            _stonePositions.Add(pos);
        }
        return pos;
    }

    void BuildPlants()
    {
        // A few right at the start, so the first plant wakes within seconds (teaches without text).
        for (int i = 0; i < 3; i++) AddPlant(RandomAround(Vector3.zero, 1.5f, 3f));

        // Plants beside every third stone.
        for (int i = 2; i < _stonePositions.Count; i += 3)
            AddPlant(RandomAround(_stonePositions[i], 1.2f, 2.2f));

        // A grove of ten at the end of each branch (every branch's last stone).
        int[] groveEnds = { 12 + 14 - 1, 12 + 28 - 1, 12 + 42 - 1, _stonePositions.Count - 1 };
        foreach (int idx in groveEnds)
            for (int i = 0; i < 10; i++)
                AddPlant(RandomAround(_stonePositions[idx], 0.8f, 4f));
    }

    void AddPlant(Vector3 pos)
    {
        var plant = new GameObject("Plant");
        plant.transform.position = pos;

        var stem = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        Destroy(stem.GetComponent<Collider>());
        stem.transform.SetParent(plant.transform, false);
        stem.transform.localPosition = new Vector3(0f, 0.5f, 0f);
        stem.transform.localScale = new Vector3(0.06f, 0.5f, 0.06f);
        stem.GetComponent<Renderer>().material.color = new Color(0.08f, 0.15f, 0.1f);

        var bulb = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        Destroy(bulb.GetComponent<Collider>());
        bulb.transform.SetParent(plant.transform, false);
        bulb.transform.localPosition = new Vector3(0f, 1.05f, 0f);
        bulb.transform.localScale = Vector3.one * 0.35f;

        var r = new Revealable
        {
            tf = plant.transform,
            mat = bulb.GetComponent<Renderer>().material,
            fullScale = Vector3.one * Mathf.Lerp(0.9f, 1.5f, (float)_rng.NextDouble()),
            glow = PlantColors[_rng.Next(PlantColors.Length)],
            pulseOffset = (float)_rng.NextDouble() * 6.28f,
            isPlant = true,
        };
        r.mat.color = new Color(0.1f, 0.1f, 0.12f);
        r.mat.EnableKeyword("_EMISSION");
        plant.transform.localScale = r.fullScale * 0.45f; // sleeping: small and closed
        _plants.Add(r);
    }

    void BuildTrees()
    {
        // Dark silhouettes for shape and depth. Kept off the paths.
        for (int i = 0; i < 70; i++)
        {
            Vector3 p = new Vector3(Rand(-ValleyHalfSize, ValleyHalfSize), 0f, Rand(-ValleyHalfSize, ValleyHalfSize));
            if (NearPath(p, 2.5f) || p.magnitude < 4f) continue;
            var t = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            Destroy(t.GetComponent<Collider>());
            float h = Rand(2.5f, 6f);
            t.transform.position = p + Vector3.up * h;
            t.transform.localScale = new Vector3(Rand(0.3f, 0.7f), h, Rand(0.3f, 0.7f));
            t.GetComponent<Renderer>().material.color = new Color(0.04f, 0.05f, 0.06f);
        }
    }

    void BuildLantern()
    {
        var spirit = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        spirit.name = "Lantern Spirit";
        Destroy(spirit.GetComponent<Collider>());
        spirit.transform.localScale = Vector3.one * 0.5f;
        var m = spirit.GetComponent<Renderer>().material;
        m.color = new Color(1f, 0.85f, 0.5f);
        m.EnableKeyword("_EMISSION");
        m.SetColor("_EmissionColor", new Color(1f, 0.75f, 0.4f) * 4f);
        _lantern = spirit.transform;
        _lantern.position = new Vector3(0f, 0.9f, 0f);

        var lightGo = new GameObject("Lantern Light");
        lightGo.transform.SetParent(_lantern, false);
        _lanternLight = lightGo.AddComponent<Light>();
        _lanternLight.type = LightType.Point;
        _lanternLight.color = new Color(1f, 0.8f, 0.5f);
        _lanternLight.range = lanternLightRange;
        _lanternLight.intensity = lanternLightIntensity;
        _lanternLight.shadows = LightShadows.Soft;
    }

    void SetUpCamera()
    {
        _cam = Camera.main;
        if (_cam == null)
        {
            var camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            _cam = camGo.AddComponent<Camera>();
        }
        _cam.clearFlags = CameraClearFlags.SolidColor;
        _cam.backgroundColor = FogColor;
        _cam.GetUniversalAdditionalCameraData().renderPostProcessing = true;
        _cam.transform.position = _lantern.position + new Vector3(0f, 9f, -8f);
        _cam.transform.LookAt(_lantern.position);
    }

    void BuildGlowVolume()
    {
        var volGo = new GameObject("Prototype Glow Volume");
        var vol = volGo.AddComponent<Volume>();
        vol.isGlobal = true;
        vol.priority = 10f; // wins over any volume the template scene already has
        var profile = ScriptableObject.CreateInstance<VolumeProfile>();
        var bloom = profile.Add<Bloom>(true);
        bloom.intensity.Override(bloomIntensity);
        bloom.threshold.Override(0.9f);
        bloom.scatter.Override(0.7f);
        var vignette = profile.Add<Vignette>(true);
        vignette.intensity.Override(0.35f);
        vol.profile = profile;
    }

    // ---------- Play ----------

    void Update()
    {
        ReadInput();
        MoveLantern();
        RevealNearby();
        FollowCamera();
    }

    void ReadInput()
    {
        // Click or tap and hold: the lantern drifts toward that point.
        Vector2? screenPoint = null;
        if (ETouch.activeTouches.Count > 0) screenPoint = ETouch.activeTouches[0].screenPosition;
        else if (Mouse.current != null && Mouse.current.leftButton.isPressed) screenPoint = Mouse.current.position.ReadValue();

        if (screenPoint.HasValue)
        {
            Ray ray = _cam.ScreenPointToRay(screenPoint.Value);
            var floor = new Plane(Vector3.up, Vector3.zero);
            if (floor.Raycast(ray, out float enter)) _target = ray.GetPoint(enter);
        }

        // Keyboard: WASD or arrows move directly.
        var kb = Keyboard.current;
        if (kb != null)
        {
            Vector3 dir = Vector3.zero;
            if (kb.wKey.isPressed || kb.upArrowKey.isPressed) dir.z += 1f;
            if (kb.sKey.isPressed || kb.downArrowKey.isPressed) dir.z -= 1f;
            if (kb.dKey.isPressed || kb.rightArrowKey.isPressed) dir.x += 1f;
            if (kb.aKey.isPressed || kb.leftArrowKey.isPressed) dir.x -= 1f;
            if (dir != Vector3.zero) _target = _lantern.position + dir.normalized * 1.5f;
        }
    }

    void MoveLantern()
    {
        Vector3 pos = _lantern.position;
        Vector3 flatTarget = new Vector3(_target.x, 0f, _target.z);
        Vector3 flatPos = new Vector3(pos.x, 0f, pos.z);
        flatPos = Vector3.MoveTowards(flatPos, flatTarget, moveSpeed * Time.deltaTime);
        flatPos.x = Mathf.Clamp(flatPos.x, -ValleyHalfSize, ValleyHalfSize);
        flatPos.z = Mathf.Clamp(flatPos.z, -ValleyHalfSize, ValleyHalfSize);
        float bob = 0.9f + Mathf.Sin(Time.time * 2f) * 0.12f;
        _lantern.position = new Vector3(flatPos.x, bob, flatPos.z);

        // Let tuning changes made in the Inspector take effect live.
        _lanternLight.range = lanternLightRange;
        _lanternLight.intensity = lanternLightIntensity;
        RenderSettings.fogDensity = fogDensity;
    }

    void RevealNearby()
    {
        Vector3 here = new Vector3(_lantern.position.x, 0f, _lantern.position.z);

        foreach (var s in _stones)
        {
            if (!s.lit && Flat(s.tf.position, here) < stoneRevealRadius) s.lit = true;
            if (s.lit && s.progress < 1f) Advance(s, stoneGlow);
        }

        foreach (var p in _plants)
        {
            if (!p.lit && Flat(p.tf.position, here) < plantWakeRadius)
            {
                p.lit = true;
                _plantsAwake++;
                if (_plantsAwake % 10 == 0 || _plantsAwake == _plants.Count)
                    Debug.Log($"[Lantern] {_plantsAwake}/{_plants.Count} plants awake at {Clock(Time.time - _startTime)}");
            }
            if (p.lit) { if (p.progress < 1f) Advance(p, plantGlow); }
            else
            {
                // Sleeping: a faint slow pulse, visible as a speck in the dark.
                float pulse = (Mathf.Sin(Time.time * 1.3f + p.pulseOffset) * 0.5f + 0.5f) * sleepingPulse;
                p.mat.SetColor("_EmissionColor", p.glow * pulse);
            }
        }
    }

    void Advance(Revealable r, float glowStrength)
    {
        r.progress = Mathf.Min(1f, r.progress + Time.deltaTime / revealSeconds);
        float e = 1f - Mathf.Pow(1f - r.progress, 3f); // ease out
        Vector3 from = r.isPlant ? r.fullScale * 0.45f : Vector3.zero;
        r.tf.localScale = Vector3.Lerp(from, r.fullScale, e);
        r.mat.SetColor("_EmissionColor", r.glow * (glowStrength * e));
    }

    void FollowCamera()
    {
        Vector3 desired = _lantern.position + new Vector3(0f, 9f, -8f);
        _cam.transform.position = Vector3.Lerp(_cam.transform.position, desired, 3f * Time.deltaTime);
        _cam.transform.LookAt(_lantern.position);
    }

    // ---------- Helpers ----------

    static float Flat(Vector3 a, Vector3 b) => Vector2.Distance(new Vector2(a.x, a.z), new Vector2(b.x, b.z));

    bool NearPath(Vector3 p, float dist)
    {
        foreach (var s in _stonePositions) if (Flat(s, p) < dist) return true;
        return false;
    }

    Vector3 RandomAround(Vector3 centre, float minR, float maxR)
    {
        float a = Rand(0f, Mathf.PI * 2f);
        float d = Rand(minR, maxR);
        return centre + new Vector3(Mathf.Cos(a) * d, 0f, Mathf.Sin(a) * d);
    }

    float Rand(float min, float max) => min + (float)_rng.NextDouble() * (max - min);

    static string Clock(float seconds) => $"{(int)(seconds / 60f)}:{(int)(seconds % 60f):00}";
}
