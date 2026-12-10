using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

/// <summary>
/// Builds the whole Neon Courier game scene from code (Stories 002-007): a night-time neon district with lit towers,
/// signs, holographic billboards, alleys, plazas, jump humps and an elevated diagonal expressway; wet reflective roads,
/// fog, rain and post-processing; the player car, traffic, delivery jobs, HUD and sound.
/// Everything generated goes to Assets/Generated/NeonCity (rebuilt each run) and Assets/Scenes/NeonCity.unity.
/// Tuning assets in Assets/Data are created once and then kept, so your tuning survives a rebuild.
/// The layout is seeded, so every rebuild gives the same city.
/// </summary>
public static class NeonCityBuilder
{
    private const string GenRoot = "Assets/Generated/NeonCity";
    private const string ScenePath = "Assets/Scenes/NeonCity.unity";
    private const string CarTuningPath = "Assets/Data/CarTuning.asset";
    private const string GameTuningPath = "Assets/Data/GameTuning.asset";
    private const string PlayerCarModelPath = "Assets/Models/PlayerCar.fbx"; // made by tools/blender/make_player_car.py
    private const int Seed = 20261210;

    // City grid: (N + 1) road lines each way, S metres apart. Must match the TrafficSystem values set below.
    private const int N = 8;
    private const float S = 80f;
    private const float RoadW = 18f;
    private const float HalfRoad = RoadW * 0.5f;
    private const float LaneOffset = 4.5f;
    private const float SidewalkW = 4f;
    private const float AlleyW = 9f;
    private const float AlleySidewalk = 2f;
    private const float CityMax = N * S;

    // Elevated expressway between two plaza blocks.
    private const float DeckHeight = 11f;
    private const float RampLength = 70f;
    private const float DeckWidth = 14f;
    private const float SlabThickness = 1f;
    private static readonly Vector2Int ExpresswayFrom = new Vector2Int(1, 1);
    private static readonly Vector2Int ExpresswayTo = new Vector2Int(6, 6);
    private static readonly Vector2Int[] StatuePlazas = { new Vector2Int(3, 5), new Vector2Int(5, 2) };

    private static readonly Color FogColor = new Color(0.075f, 0.03f, 0.13f);
    private static readonly Color PinkColor = new Color(1f, 0.12f, 0.6f);
    private static readonly Color CyanColor = new Color(0.1f, 0.9f, 1f);
    private static readonly Color PurpleColor = new Color(0.55f, 0.18f, 1f);
    private static readonly Color WhiteColor = new Color(1f, 0.97f, 0.92f);
    private static readonly Color AmberColor = new Color(1f, 0.55f, 0.08f);

    private enum BlockKind { Buildings, AlleyX, AlleyZ, Plaza, Garage }

    // Neon sub-mesh slots.
    private const int Pink = 0, Cyan = 1, Purple = 2, White = 3;

    private static System.Random _rng;
    private static Shader _litShader;
    private static Mesh _meshContainer;
    private static int _signCount, _signLights, _billboardCount, _kickerAlleys;

    private static Material _facade, _roof, _asphalt, _deck, _pavement, _plaza, _lineWhite, _lineEdge, _concrete, _glass;
    private static Material _neonPink, _neonCyan, _neonPurple, _neonWhite, _neonAmber, _beamAmber, _beamCore, _tailRed, _tailRedStatic;
    private static Material _carBody, _carTrim, _rim, _rubber, _trail, _rain;
    private static Material[] _neonSet;
    private static Material[] _trafficBodies;
    private static readonly List<Material> _signMats = new List<Material>();
    private static readonly List<Color> _signColors = new List<Color>();
    private static readonly List<Material> _adMats = new List<Material>();

    private static BlockKind[,] _kinds;
    private static readonly List<Vector3> _dropOffs = new List<Vector3>();
    private static readonly List<ReflectionProbe> _probes = new List<ReflectionProbe>();
    private static Transform _cityRoot, _collidersRoot, _lightsRoot, _propsRoot;

    /// <summary>Builds (or rebuilds) the full game scene and opens it. Press Play afterwards.</summary>
    [MenuItem("Neon Courier/Build Neon City (Full Game)")]
    public static void Build()
    {
        if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
        {
            return;
        }
        try
        {
            BuildAll();
        }
        finally
        {
            EditorUtility.ClearProgressBar();
        }
    }

    private static void BuildAll()
    {
        _rng = new System.Random(Seed);
        _meshContainer = null;
        _signCount = _signLights = _billboardCount = _kickerAlleys = 0;
        _dropOffs.Clear();
        _probes.Clear();
        _signMats.Clear();
        _signColors.Clear();
        _adMats.Clear();

        Progress("Preparing", 0f);
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        if (AssetDatabase.IsValidFolder(GenRoot))
        {
            AssetDatabase.DeleteAsset(GenRoot);
        }
        EnsureFolder("Assets", "Generated");
        EnsureFolder("Assets/Generated", "NeonCity");
        EnsureFolder(GenRoot, "Textures");
        EnsureFolder(GenRoot, "Materials");
        EnsureFolder(GenRoot, "Meshes");
        EnsureFolder(GenRoot, "Probes");
        EnsureFolder("Assets", "Data");
        EnsureFolder("Assets", "Scenes");

        CarTuning carTuning = LoadOrCreate<CarTuning>(CarTuningPath);
        GameTuning gameTuning = LoadOrCreate<GameTuning>(GameTuningPath);

        Progress("Textures and materials", 0.03f);
        _litShader = FindShader("Universal Render Pipeline/Lit");
        CreateMaterials();
        SetupEnvironment();

        _cityRoot = new GameObject("City").transform;
        _collidersRoot = new GameObject("Colliders").transform;
        _collidersRoot.SetParent(_cityRoot, false);
        _lightsRoot = new GameObject("Neon Lights").transform;
        _propsRoot = new GameObject("Props").transform;
        _propsRoot.SetParent(_cityRoot, false);

        PlanBlocks();
        Progress("Roads", 0.12f);
        BuildGroundAndRoads();

        for (int bx = 0; bx < N; bx++)
        {
            for (int bz = 0; bz < N; bz++)
            {
                Progress($"Buildings {bx * N + bz + 1}/{N * N}", 0.15f + 0.4f * (bx * N + bz) / (N * N));
                BuildBlock(bx, bz);
            }
        }

        Progress("Boundary and skyline", 0.56f);
        BuildBoundaryAndSkyline();
        Progress("Expressway", 0.6f);
        BuildExpressway();
        BuildGarage();
        BuildPlazaFeatures();
        CollectRoadDropOffs();

        Progress("Car, traffic and game", 0.66f);
        BuildGame(carTuning, gameTuning);

        Progress("Reflection probes", 0.72f);
        CreateProbes();
        AssetDatabase.SaveAssets();
        EditorSceneManager.SaveScene(EditorSceneManager.GetActiveScene(), ScenePath);
        BakeProbes();

        EditorSceneManager.MarkSceneDirty(EditorSceneManager.GetActiveScene());
        EditorSceneManager.SaveScene(EditorSceneManager.GetActiveScene(), ScenePath);
        AddSceneToBuildSettings();
        AssetDatabase.SaveAssets();
        Debug.Log("Neon Courier: built Assets/Scenes/NeonCity.unity. Press Play to start a shift.");
    }

    // ------------------------------------------------------------------ Environment

    private static void SetupEnvironment()
    {
        RenderSettings.fog = true;
        RenderSettings.fogMode = FogMode.Exponential;
        RenderSettings.fogDensity = 0.0052f;
        RenderSettings.fogColor = FogColor;
        RenderSettings.skybox = null;
        RenderSettings.ambientMode = AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = new Color(0.16f, 0.1f, 0.28f);
        RenderSettings.ambientEquatorColor = new Color(0.1f, 0.06f, 0.16f);
        RenderSettings.ambientGroundColor = new Color(0.03f, 0.02f, 0.05f);

        GameObject moon = new GameObject("Moonlight");
        Light light = moon.AddComponent<Light>();
        light.type = UnityEngine.LightType.Directional;
        light.color = new Color(0.55f, 0.62f, 1f);
        light.intensity = 0.25f;
        light.shadows = LightShadows.Soft;
        light.shadowStrength = 0.75f;
        moon.transform.rotation = Quaternion.Euler(42f, 150f, 0f);
    }

    // ------------------------------------------------------------------ Layout

    private static void PlanBlocks()
    {
        _kinds = new BlockKind[N, N];
        _kinds[0, 0] = BlockKind.Garage;
        _kinds[ExpresswayFrom.x, ExpresswayFrom.y] = BlockKind.Plaza;
        _kinds[ExpresswayTo.x, ExpresswayTo.y] = BlockKind.Plaza;
        foreach (Vector2Int plaza in StatuePlazas)
        {
            _kinds[plaza.x, plaza.y] = BlockKind.Plaza;
        }
        for (int bx = 0; bx < N; bx++)
        {
            for (int bz = 0; bz < N; bz++)
            {
                if (_kinds[bx, bz] != BlockKind.Buildings || bx == bz) continue;
                if (Chance(0.34f))
                {
                    _kinds[bx, bz] = Chance(0.5f) ? BlockKind.AlleyX : BlockKind.AlleyZ;
                }
            }
        }
    }

    private static Rect BlockInterior(int bx, int bz)
    {
        return new Rect(bx * S + HalfRoad, bz * S + HalfRoad, S - RoadW, S - RoadW);
    }

    private static Vector3 BlockCenter(int bx, int bz)
    {
        return new Vector3((bx + 0.5f) * S, 0f, (bz + 0.5f) * S);
    }

    private static Rect Inset(Rect r, float amount)
    {
        return new Rect(r.xMin + amount, r.yMin + amount, r.width - amount * 2f, r.height - amount * 2f);
    }

    // ------------------------------------------------------------------ Ground, roads, sidewalks

    private static void BuildGroundAndRoads()
    {
        GameObject ground = new GameObject("Ground Collider");
        ground.transform.SetParent(_collidersRoot, false);
        ground.transform.position = new Vector3(CityMax * 0.5f, -0.5f, CityMax * 0.5f);
        BoxCollider groundCollider = ground.AddComponent<BoxCollider>();
        groundCollider.size = new Vector3(CityMax + 900f, 1f, CityMax + 900f);

        // Asphalt everywhere, in 60 m tiles (world-space UVs so the wet puddle texture never stretches).
        MeshBuilder asphalt = new MeshBuilder(1);
        const float extent = 420f;
        const int tiles = 24;
        float step = (CityMax + extent * 2f) / tiles;
        for (int i = 0; i < tiles; i++)
        {
            for (int j = 0; j < tiles; j++)
            {
                float x0 = -extent + i * step, z0 = -extent + j * step;
                asphalt.FlatQuad(x0, z0, x0 + step, z0 + step, 0f, 1f / 16f, 0);
            }
        }
        MeshObject("Asphalt", asphalt, new[] { _asphalt }, _cityRoot, false);

        MeshBuilder markings = new MeshBuilder(2);
        for (int line = 0; line <= N; line++)
        {
            for (int seg = 0; seg < N; seg++)
            {
                float c = line * S;
                float a = seg * S + HalfRoad;
                float b = (seg + 1) * S - HalfRoad;
                RoadMarkings(markings, true, c, a, b);
                RoadMarkings(markings, false, c, a, b);
            }
        }
        MeshObject("Road Markings", markings, new[] { _lineWhite, _lineEdge }, _cityRoot, false);

        MeshBuilder sidewalks = new MeshBuilder(1);
        MeshBuilder plazas = new MeshBuilder(1);
        for (int bx = 0; bx < N; bx++)
        {
            for (int bz = 0; bz < N; bz++)
            {
                Rect r = BlockInterior(bx, bz);
                const float y = 0.05f;
                switch (_kinds[bx, bz])
                {
                    case BlockKind.Plaza:
                        plazas.FlatQuad(r.xMin, r.yMin, r.xMax, r.yMax, y, 1f / 8f, 0);
                        break;
                    case BlockKind.AlleyX:
                    {
                        float c = r.center.y;
                        sidewalks.FlatQuad(r.xMin, r.yMin, r.xMax, c - AlleyW * 0.5f, y, 1f / 6f, 0);
                        sidewalks.FlatQuad(r.xMin, c + AlleyW * 0.5f, r.xMax, r.yMax, y, 1f / 6f, 0);
                        break;
                    }
                    case BlockKind.AlleyZ:
                    {
                        float c = r.center.x;
                        sidewalks.FlatQuad(r.xMin, r.yMin, c - AlleyW * 0.5f, r.yMax, y, 1f / 6f, 0);
                        sidewalks.FlatQuad(c + AlleyW * 0.5f, r.yMin, r.xMax, r.yMax, y, 1f / 6f, 0);
                        break;
                    }
                    default:
                        sidewalks.FlatQuad(r.xMin, r.yMin, r.xMax, r.yMax, y, 1f / 6f, 0);
                        break;
                }
            }
        }
        MeshObject("Sidewalks", sidewalks, new[] { _pavement }, _cityRoot, false);
        MeshObject("Plazas", plazas, new[] { _plaza }, _cityRoot, false);
    }

    private static void RoadMarkings(MeshBuilder mb, bool alongZ, float c, float a, float b)
    {
        const float y = 0.03f;
        for (float s = a + 5f; s + 3f <= b - 5f; s += 7f)
        {
            Mark(mb, alongZ, c - 0.12f, c + 0.12f, s, s + 3f, y, 0);
        }
        Mark(mb, alongZ, c - HalfRoad + 0.5f, c - HalfRoad + 0.75f, a, b, y, 1);
        Mark(mb, alongZ, c + HalfRoad - 0.75f, c + HalfRoad - 0.5f, a, b, y, 1);
        for (float k = -HalfRoad + 1.2f; k < HalfRoad - 1f; k += 1.6f)
        {
            Mark(mb, alongZ, c + k, c + k + 0.8f, a + 0.6f, a + 3.6f, y, 0);
            Mark(mb, alongZ, c + k, c + k + 0.8f, b - 3.6f, b - 0.6f, y, 0);
        }
    }

    private static void Mark(MeshBuilder mb, bool alongZ, float across0, float across1, float along0, float along1, float y, int sub)
    {
        if (alongZ) mb.FlatQuad(across0, along0, across1, along1, y, 0.25f, sub);
        else mb.FlatQuad(along0, across0, along1, across1, y, 0.25f, sub);
    }

    // ------------------------------------------------------------------ Blocks and buildings

    private static void BuildBlock(int bx, int bz)
    {
        Rect interior = BlockInterior(bx, bz);
        BlockKind kind = _kinds[bx, bz];
        MeshBuilder facade = new MeshBuilder(2);
        MeshBuilder neon = new MeshBuilder(4);
        List<Rect> regions = new List<Rect>();

        switch (kind)
        {
            case BlockKind.Buildings:
                regions.Add(Inset(interior, SidewalkW));
                break;
            case BlockKind.AlleyX:
            case BlockKind.AlleyZ:
            {
                bool axisX = kind == BlockKind.AlleyX;
                Rect inner = Inset(interior, SidewalkW);
                float c = axisX ? interior.center.y : interior.center.x;
                float lowEnd = c - AlleyW * 0.5f - AlleySidewalk;
                float highStart = c + AlleyW * 0.5f + AlleySidewalk;
                if (axisX)
                {
                    regions.Add(Rect.MinMaxRect(inner.xMin, inner.yMin, inner.xMax, lowEnd));
                    regions.Add(Rect.MinMaxRect(inner.xMin, highStart, inner.xMax, inner.yMax));
                }
                else
                {
                    regions.Add(Rect.MinMaxRect(inner.xMin, inner.yMin, lowEnd, inner.yMax));
                    regions.Add(Rect.MinMaxRect(highStart, inner.yMin, inner.xMax, inner.yMax));
                }
                BuildAlleyDetails(interior, axisX, neon);
                break;
            }
            case BlockKind.Garage:
                regions.Add(Rect.MinMaxRect(interior.xMin + SidewalkW, interior.yMin + 26f, interior.xMax - SidewalkW, interior.yMax - SidewalkW));
                regions.Add(Rect.MinMaxRect(interior.xMin + SidewalkW, interior.yMin + SidewalkW, interior.xMin + 31f, interior.yMin + 22f));
                break;
            case BlockKind.Plaza:
                break;
        }

        foreach (Rect region in regions)
        {
            List<Rect> lots = new List<Rect>();
            Subdivide(region, lots, 0);
            foreach (Rect lot in lots)
            {
                BuildBuilding(lot, region, facade, neon, kind == BlockKind.Garage);
            }
        }

        StreetLamps(interior, neon, facade, kind == BlockKind.Garage);

        string id = $"{bx}_{bz}";
        MeshObject("Block " + id, facade, new[] { _facade, _roof }, _cityRoot, true);
        MeshObject("Neon " + id, neon, _neonSet, _cityRoot, false);
    }

    private static void Subdivide(Rect r, List<Rect> lots, int depth)
    {
        const float maxLot = 30f;
        if ((r.width <= maxLot && r.height <= maxLot) || depth > 6)
        {
            lots.Add(r);
            return;
        }
        if (r.width >= r.height)
        {
            float cut = r.xMin + r.width * Range(0.38f, 0.62f);
            Subdivide(Rect.MinMaxRect(r.xMin, r.yMin, cut, r.yMax), lots, depth + 1);
            Subdivide(Rect.MinMaxRect(cut, r.yMin, r.xMax, r.yMax), lots, depth + 1);
        }
        else
        {
            float cut = r.yMin + r.height * Range(0.38f, 0.62f);
            Subdivide(Rect.MinMaxRect(r.xMin, r.yMin, r.xMax, cut), lots, depth + 1);
            Subdivide(Rect.MinMaxRect(r.xMin, cut, r.xMax, r.yMax), lots, depth + 1);
        }
    }

    private static void BuildBuilding(Rect lot, Rect region, MeshBuilder facade, MeshBuilder neon, bool low)
    {
        Rect b = Inset(lot, 0.6f);
        if (b.width < 6f || b.height < 6f || InExpresswayBand(b)) return;

        float fromCenter = Vector2.Distance(b.center, new Vector2(CityMax * 0.5f, CityMax * 0.5f)) / (CityMax * 0.6f);
        float height = Mathf.Lerp(58f, 18f, Mathf.Clamp01(fromCenter)) * Range(0.65f, 1.35f);
        if (Chance(0.07f)) height = Range(95f, 150f);
        if (low) height = Mathf.Min(height, 24f);
        height = Mathf.Max(10f, height);

        Vector2 windowScale = new Vector2(1f / 25.6f, 1f / 28.8f);
        Vector2 offset = new Vector2(_rng.Next(8) / 8f, _rng.Next(8) / 8f);
        facade.Box(new Vector3(b.xMin, 0f, b.yMin), new Vector3(b.xMax, height, b.yMax), 0, 1, windowScale, offset, 1f / 8f);

        Rect top = b;
        float topHeight = height;
        if (height > 45f && b.width > 16f && b.height > 16f && Chance(0.5f))
        {
            top = Inset(b, Range(2.5f, 5f));
            topHeight = height + Range(10f, 35f);
            facade.Box(new Vector3(top.xMin, height, top.yMin), new Vector3(top.xMax, topHeight, top.yMax), 0, 1, windowScale, offset, 1f / 8f);
        }

        AddCollider(new Vector3(b.center.x, height * 0.5f, b.center.y), new Vector3(b.width, height, b.height));

        List<Vector3> faces = new List<Vector3>();
        if (Mathf.Abs(b.xMin - region.xMin) < 1.5f) faces.Add(Vector3.left);
        if (Mathf.Abs(b.xMax - region.xMax) < 1.5f) faces.Add(Vector3.right);
        if (Mathf.Abs(b.yMin - region.yMin) < 1.5f) faces.Add(Vector3.back);
        if (Mathf.Abs(b.yMax - region.yMax) < 1.5f) faces.Add(Vector3.forward);
        DecorateBuilding(b, height, faces, neon, top, topHeight);
    }

    private static bool InExpresswayBand(Rect b)
    {
        float bandHalf = (DeckWidth * 0.5f + 3f) * 1.41421f;
        float lo = b.xMin - b.yMax, hi = b.xMax - b.yMin;
        bool crosses = lo < bandHalf && hi > -bandHalf;
        Vector3 a = BlockCenter(ExpresswayFrom.x, ExpresswayFrom.y);
        Vector3 z = BlockCenter(ExpresswayTo.x, ExpresswayTo.y);
        return crosses && b.xMax + b.yMax > a.x + a.z - 30f && b.xMin + b.yMin < z.x + z.z + 30f;
    }

    private static void DecorateBuilding(Rect b, float h, List<Vector3> faces, MeshBuilder neon, Rect top, float topHeight)
    {
        int color = _rng.Next(3);
        foreach (Vector3 face in faces)
        {
            float faceWidth = face.x != 0f ? b.height : b.width;
            Vector3 along = new Vector3(Mathf.Abs(face.z), 0f, Mathf.Abs(face.x));
            Vector3 faceCenter = FaceCenter(b, face);

            if (Chance(0.55f))
            {
                for (int s = -1; s <= 1; s += 2)
                {
                    Vector3 p = faceCenter + along * (s * faceWidth * 0.5f) + face * 0.12f;
                    neon.Strip(p + new Vector3(-0.15f, 0f, -0.15f), p + new Vector3(0.15f, h, 0.15f), color);
                }
            }
            if (Chance(0.6f))
            {
                Band(neon, faceCenter, along, face, faceWidth * 0.92f, 4.1f, 0.22f, Chance(0.5f) ? color : _rng.Next(3));
            }
            if (Chance(0.3f))
            {
                float spacing = Range(10f, 16f);
                for (float y = 12f; y < h - 4f; y += spacing)
                {
                    Band(neon, faceCenter, along, face, faceWidth, y, 0.18f, color);
                }
            }
            if (Chance(0.5f) && _signCount < 120)
            {
                AddSign(faceCenter, along, face, faceWidth, h);
            }
            if (h > 38f && faceWidth > 14f && _billboardCount < 36 && Chance(0.3f))
            {
                AddBillboard(faceCenter, face, faceWidth, h, neon);
            }
        }

        if (Chance(0.45f))
        {
            Outline(neon, top, topHeight, Chance(0.5f) ? color : _rng.Next(3));
        }
    }

    private static Vector3 FaceCenter(Rect b, Vector3 face)
    {
        if (face.x < 0f) return new Vector3(b.xMin, 0f, b.center.y);
        if (face.x > 0f) return new Vector3(b.xMax, 0f, b.center.y);
        if (face.z < 0f) return new Vector3(b.center.x, 0f, b.yMin);
        return new Vector3(b.center.x, 0f, b.yMax);
    }

    private static void Band(MeshBuilder neon, Vector3 faceCenter, Vector3 along, Vector3 face, float length, float y, float thickness, int color)
    {
        Vector3 center = faceCenter + face * 0.12f + Vector3.up * y;
        Vector3 extent = along * (length * 0.5f) + Abs(face) * 0.12f + Vector3.up * (thickness * 0.5f);
        neon.Strip(center - extent, center + extent, color);
    }

    private static void Outline(MeshBuilder neon, Rect r, float y, int color)
    {
        const float t = 0.25f;
        neon.Strip(new Vector3(r.xMin - t, y, r.yMin - t), new Vector3(r.xMax + t, y + t, r.yMin + t), color);
        neon.Strip(new Vector3(r.xMin - t, y, r.yMax - t), new Vector3(r.xMax + t, y + t, r.yMax + t), color);
        neon.Strip(new Vector3(r.xMin - t, y, r.yMin - t), new Vector3(r.xMin + t, y + t, r.yMax + t), color);
        neon.Strip(new Vector3(r.xMax - t, y, r.yMin - t), new Vector3(r.xMax + t, y + t, r.yMax + t), color);
    }

    private static void AddSign(Vector3 faceCenter, Vector3 along, Vector3 face, float faceWidth, float h)
    {
        float signHeight = Range(4.5f, 8f);
        float maxBase = Mathf.Min(14f, h - signHeight - 1f);
        if (maxBase < 4.5f) return;
        float y = Range(4.5f, maxBase);
        Vector3 position = faceCenter + along * (Range(-0.35f, 0.35f) * faceWidth) + face * 1.3f + Vector3.up * (y + signHeight * 0.5f);
        int index = _rng.Next(_signMats.Count);
        // Board sticks out from the wall, readable by drivers looking along the street.
        Cube("Sign", position, Quaternion.LookRotation(along), new Vector3(1.8f, signHeight, 0.25f), _signMats[index], _propsRoot, false);
        _signCount++;
        if (_signLights < 60 && Chance(0.65f))
        {
            PointLight("Sign Light", position + face * 1.6f, _signColors[index], 3f, 16f, _lightsRoot);
            _signLights++;
        }
    }

    private static void AddBillboard(Vector3 faceCenter, Vector3 face, float faceWidth, float h, MeshBuilder neon)
    {
        float width = Mathf.Min(faceWidth - 3f, Range(10f, 16f));
        float height = width * Range(0.5f, 0.7f);
        float y = Range(h * 0.45f, Mathf.Max(h * 0.45f, h - height * 0.5f - 2f));
        Vector3 position = faceCenter + face * 0.35f + Vector3.up * y;
        GameObject board = Cube("Holo Billboard", position, Quaternion.LookRotation(face), new Vector3(width, height, 0.4f), _adMats[_rng.Next(_adMats.Count)], _propsRoot, false);
        Hologram holo = board.AddComponent<Hologram>();
        holo.ScrollSpeed = Chance(0.5f) ? new Vector2(0f, Range(0.02f, 0.08f)) : new Vector2(Range(0.03f, 0.07f), 0f);
        holo.FlickerRate = Range(0.2f, 0.6f);
        _billboardCount++;

        Vector3 along = new Vector3(Mathf.Abs(face.z), 0f, Mathf.Abs(face.x));
        int frameColor = _rng.Next(3);
        Band(neon, position - Vector3.up * y, along, face, width + 0.6f, y - height * 0.5f - 0.2f, 0.2f, frameColor);
        Band(neon, position - Vector3.up * y, along, face, width + 0.6f, y + height * 0.5f + 0.2f, 0.2f, frameColor);
    }

    private static void StreetLamps(Rect interior, MeshBuilder neon, MeshBuilder facade, bool garageBlock)
    {
        for (int side = 0; side < 4; side++)
        {
            for (int k = 0; k < 2; k++)
            {
                float t = k == 0 ? 0.25f : 0.75f;
                Vector3 basePoint;
                Vector3 toRoad;
                switch (side)
                {
                    case 0: basePoint = new Vector3(interior.xMin + 1f, 0f, Mathf.Lerp(interior.yMin, interior.yMax, t)); toRoad = Vector3.left; break;
                    case 1: basePoint = new Vector3(interior.xMax - 1f, 0f, Mathf.Lerp(interior.yMin, interior.yMax, t)); toRoad = Vector3.right; break;
                    case 2: basePoint = new Vector3(Mathf.Lerp(interior.xMin, interior.xMax, t), 0f, interior.yMin + 1f); toRoad = Vector3.back; break;
                    default: basePoint = new Vector3(Mathf.Lerp(interior.xMin, interior.xMax, t), 0f, interior.yMax - 1f); toRoad = Vector3.forward; break;
                }
                if (garageBlock && side == 1 && basePoint.z < interior.yMin + 26f) continue;
                facade.Box(basePoint + new Vector3(-0.12f, 0f, -0.12f), basePoint + new Vector3(0.12f, 7f, 0.12f), 1, 1, Vector2.one, Vector2.zero, 1f);
                Vector3 armEnd = basePoint + toRoad * 1.8f + Vector3.up * 7f;
                facade.Box(Vector3.Min(basePoint + Vector3.up * 6.9f, armEnd) - new Vector3(0.06f, 0f, 0.06f),
                           Vector3.Max(basePoint + Vector3.up * 7.05f, armEnd) + new Vector3(0.06f, 0f, 0.06f), 1, 1, Vector2.one, Vector2.zero, 1f);
                Vector3 head = armEnd - Vector3.up * 0.1f;
                neon.Strip(head - new Vector3(0.35f, 0.08f, 0.35f), head + new Vector3(0.35f, 0.02f, 0.35f), White);
            }
        }
    }

    private static void BuildAlleyDetails(Rect interior, bool axisX, MeshBuilder neon)
    {
        float c = axisX ? interior.center.y : interior.center.x;
        float start = axisX ? interior.xMin : interior.yMin;
        float end = axisX ? interior.xMax : interior.yMax;
        float half = AlleyW * 0.5f + 0.6f;

        // Glowing cyan arches mark both alley entrances so shortcuts are easy to spot.
        foreach (float e in new[] { start + 0.3f, end - 0.3f })
        {
            neon.Strip(AlleyPoint(axisX, e - 0.2f, c - half - 0.2f, 0f), AlleyPoint(axisX, e + 0.2f, c - half + 0.2f, 7.5f), Cyan);
            neon.Strip(AlleyPoint(axisX, e - 0.2f, c + half - 0.2f, 0f), AlleyPoint(axisX, e + 0.2f, c + half + 0.2f, 7.5f), Cyan);
            neon.Strip(AlleyPoint(axisX, e - 0.2f, c - half - 0.2f, 7.3f), AlleyPoint(axisX, e + 0.2f, c + half + 0.2f, 7.7f), Cyan);
            neon.Strip(AlleyPoint(axisX, e - 0.15f, c - 1.2f, 6.2f), AlleyPoint(axisX, e + 0.15f, c + 1.2f, 6.6f), Pink);
            PointLight("Alley Arch Light", AlleyPoint(axisX, e, c, 6f), CyanColor, 3.5f, 18f, _lightsRoot);
        }

        // Neon strips hung across the alley overhead.
        int stripColor = _rng.Next(3);
        for (float s = start + 8f; s < end - 6f; s += Range(6f, 9f))
        {
            float y = Range(6.5f, 11f);
            neon.Strip(AlleyPoint(axisX, s - 0.08f, c - AlleyW * 0.5f - 2f, y), AlleyPoint(axisX, s + 0.08f, c + AlleyW * 0.5f + 2f, y + 0.12f), stripColor);
            stripColor = (stripColor + 1) % 3;
        }
        PointLight("Alley Light", AlleyPoint(axisX, Mathf.Lerp(start, end, 0.35f), c, 7f), PinkColor, 3f, 16f, _lightsRoot);
        PointLight("Alley Light", AlleyPoint(axisX, Mathf.Lerp(start, end, 0.7f), c, 7f), PurpleColor, 3f, 16f, _lightsRoot);

        Vector3 dir = axisX ? Vector3.right : Vector3.forward;
        float mid = (start + end) * 0.5f;
        if (_kickerAlleys < 3)
        {
            _kickerAlleys++;
            BuildHump(AlleyPoint(axisX, mid - 6.5f, c, 0f), dir, 6.8f, 1.6f, 5f);
            _dropOffs.Add(AlleyPoint(axisX, mid + 17f, c, 0f));
        }
        else
        {
            _dropOffs.Add(AlleyPoint(axisX, mid, c, 0f));
        }
    }

    private static Vector3 AlleyPoint(bool axisX, float along, float across, float y)
    {
        return axisX ? new Vector3(along, y, across) : new Vector3(across, y, along);
    }

    // ------------------------------------------------------------------ Boundary and skyline

    private static void BuildBoundaryAndSkyline()
    {
        float inner = HalfRoad + 0.5f;
        float lo = -inner - 1f, hi = CityMax + inner + 1f;
        Wall(new Vector3(lo, 0f, lo), new Vector3(-inner, 5f, hi));
        Wall(new Vector3(CityMax + inner, 0f, lo), new Vector3(hi, 5f, hi));
        Wall(new Vector3(lo, 0f, lo), new Vector3(hi, 5f, -inner));
        Wall(new Vector3(lo, 0f, CityMax + inner), new Vector3(hi, 5f, hi));

        MeshBuilder edge = new MeshBuilder(4);
        edge.Strip(new Vector3(-inner - 0.05f, 4.9f, lo), new Vector3(-inner + 0.1f, 5.1f, hi), Cyan);
        edge.Strip(new Vector3(CityMax + inner - 0.1f, 4.9f, lo), new Vector3(CityMax + inner + 0.05f, 5.1f, hi), Cyan);
        edge.Strip(new Vector3(lo, 4.9f, -inner - 0.05f), new Vector3(hi, 5.1f, -inner + 0.1f), Cyan);
        edge.Strip(new Vector3(lo, 4.9f, CityMax + inner - 0.1f), new Vector3(hi, 5.1f, CityMax + inner + 0.05f), Cyan);
        edge.Strip(new Vector3(-inner - 0.05f, 0.6f, lo), new Vector3(-inner + 0.1f, 0.8f, hi), Pink);
        edge.Strip(new Vector3(CityMax + inner - 0.1f, 0.6f, lo), new Vector3(CityMax + inner + 0.05f, 0.8f, hi), Pink);
        edge.Strip(new Vector3(lo, 0.6f, -inner - 0.05f), new Vector3(hi, 0.8f, -inner + 0.1f), Pink);
        edge.Strip(new Vector3(lo, 0.6f, CityMax + inner - 0.1f), new Vector3(hi, 0.8f, CityMax + inner + 0.05f), Pink);

        // Distant towers beyond the walls (no colliders): depth and glow on the horizon.
        MeshBuilder skyline = new MeshBuilder(2);
        Vector2 windowScale = new Vector2(1f / 25.6f, 1f / 28.8f);
        for (int side = 0; side < 4; side++)
        {
            for (int row = 0; row < 2; row++)
            {
                for (float t = -200f; t < CityMax + 200f; t += Range(18f, 30f))
                {
                    float distance = row == 0 ? Range(20f, 60f) : Range(75f, 170f);
                    float footprint = Range(14f, 28f);
                    float height = row == 0 ? Range(40f, 110f) : Range(70f, 220f);
                    float outward = inner + 1f + distance + footprint * 0.5f;
                    Vector3 center;
                    switch (side)
                    {
                        case 0: center = new Vector3(-outward, 0f, t); break;
                        case 1: center = new Vector3(CityMax + outward, 0f, t); break;
                        case 2: center = new Vector3(t, 0f, -outward); break;
                        default: center = new Vector3(t, 0f, CityMax + outward); break;
                    }
                    Vector3 half = new Vector3(footprint * 0.5f, 0f, footprint * 0.5f);
                    skyline.Box(center - half, center + half + Vector3.up * height, 0, 1, windowScale,
                        new Vector2(_rng.Next(8) / 8f, _rng.Next(8) / 8f), 1f / 8f);
                    if (Chance(0.35f))
                    {
                        Outline(edge, new Rect(center.x - half.x, center.z - half.z, footprint, footprint), height, _rng.Next(3));
                    }
                }
            }
        }
        MeshObject("Skyline", skyline, new[] { _facade, _roof }, _cityRoot, false);
        MeshObject("Boundary Neon", edge, _neonSet, _cityRoot, false);
    }

    private static void Wall(Vector3 min, Vector3 max)
    {
        Cube("Boundary Wall", (min + max) * 0.5f, Quaternion.identity, max - min, _concrete, _cityRoot, true);
    }

    // ------------------------------------------------------------------ Expressway

    private static void BuildExpressway()
    {
        Transform root = new GameObject("Expressway").transform;
        root.SetParent(_cityRoot, false);
        Vector3 a = BlockCenter(ExpresswayFrom.x, ExpresswayFrom.y);
        Vector3 b = BlockCenter(ExpresswayTo.x, ExpresswayTo.y);
        Vector3 dir = b - a;
        float total = dir.magnitude;
        dir /= total;
        float angle = Mathf.Asin(DeckHeight / RampLength);
        float horizontal = RampLength * Mathf.Cos(angle);

        GameObject rampA = BuildRamp("Ramp A", a, dir, RampLength, DeckHeight, DeckWidth, _deck, root);
        GameObject rampB = BuildRamp("Ramp B", b, -dir, RampLength, DeckHeight, DeckWidth, _deck, root);
        RampRails(rampA, RampLength);
        RampRails(rampB, RampLength);

        Vector3 deckStart = a + dir * horizontal;
        Vector3 deckEnd = b - dir * horizontal;
        float deckLength = Vector3.Distance(deckStart, deckEnd);
        Quaternion rotation = Quaternion.LookRotation(dir);
        Vector3 deckCenter = (deckStart + deckEnd) * 0.5f + Vector3.up * (DeckHeight - SlabThickness * 0.5f);
        GameObject deck = Cube("Deck", deckCenter, rotation, new Vector3(DeckWidth, SlabThickness, deckLength + 0.6f), _deck, root, true);
        Rails(deck.transform, deckLength + 0.6f, 0f, 1f);

        // Lane lines on the deck.
        foreach (float x in new[] { -DeckWidth * 0.5f + 0.6f, 0f, DeckWidth * 0.5f - 0.6f })
        {
            Vector3 p = deckCenter + rotation * new Vector3(x, SlabThickness * 0.5f + 0.02f, 0f);
            Cube("Deck Line", p, rotation, new Vector3(x == 0f ? 0.2f : 0.25f, 0.02f, deckLength), x == 0f ? _lineWhite : _lineEdge, root, false);
        }

        // Pillars, kept off the roads below so traffic is never blocked.
        for (float s = horizontal * 0.4f; s < total - horizontal * 0.4f; s += 22f)
        {
            float h;
            if (s < horizontal) h = s / horizontal * DeckHeight;
            else if (s > total - horizontal) h = (total - s) / horizontal * DeckHeight;
            else h = DeckHeight;
            float pillarTop = h - SlabThickness * 1.1f;
            Vector3 p = a + dir * s;
            if (pillarTop < 3f || OnRoad(p, 3f)) continue;
            Cube("Pillar", new Vector3(p.x, pillarTop * 0.5f, p.z), rotation, new Vector3(2.4f, pillarTop, 2.4f), _concrete, root, true);
            Cube("Pillar Neon", new Vector3(p.x, 3f, p.z), rotation, new Vector3(2.6f, 0.2f, 2.6f), _neonPink, root, false);
        }

        _dropOffs.Add((deckStart + deckEnd) * 0.5f + Vector3.up * DeckHeight);
    }

    private static bool OnRoad(Vector3 p, float margin)
    {
        float mx = Mathf.Abs(p.x - Mathf.Round(p.x / S) * S);
        float mz = Mathf.Abs(p.z - Mathf.Round(p.z / S) * S);
        return mx < HalfRoad + margin || mz < HalfRoad + margin;
    }

    /// <summary>A sloped slab whose top surface starts flush with the ground at start and rises along dir.</summary>
    private static GameObject BuildRamp(string name, Vector3 start, Vector3 dir, float slopeLength, float rise, float width, Material material, Transform parent)
    {
        float angle = Mathf.Asin(Mathf.Clamp01(rise / slopeLength)) * Mathf.Rad2Deg;
        Quaternion rotation = Quaternion.LookRotation(dir) * Quaternion.Euler(-angle, 0f, 0f);
        Vector3 topStartLocal = new Vector3(0f, SlabThickness * 0.5f, -slopeLength * 0.5f);
        Vector3 center = start - rotation * topStartLocal + Vector3.down * 0.02f;
        return Cube(name, center, rotation, new Vector3(width, SlabThickness, slopeLength), material, parent, true);
    }

    private static void RampRails(GameObject ramp, float slopeLength)
    {
        Rails(ramp.transform, slopeLength * 0.8f, slopeLength * 0.1f, 1f);
    }

    // Side rails (with colliders) and glowing top strips along a slab; positions are in the slab's own frame.
    private static void Rails(Transform slab, float length, float zOffset, float heightScale)
    {
        Quaternion rotation = slab.rotation;
        Vector3 center = slab.position;
        float halfWidth = slab.localScale.x * 0.5f;
        for (int s = -1; s <= 1; s += 2)
        {
            Vector3 railLocal = new Vector3(s * (halfWidth + 0.25f), SlabThickness * 0.5f + 0.6f * heightScale, zOffset);
            Cube("Rail", center + rotation * railLocal, rotation, new Vector3(0.5f, 1.2f * heightScale, length), _concrete, slab.parent, true);
            Vector3 stripLocal = new Vector3(s * (halfWidth + 0.25f), SlabThickness * 0.5f + 1.25f * heightScale, zOffset);
            Cube("Rail Neon", center + rotation * stripLocal, rotation, new Vector3(0.14f, 0.08f, length), s < 0 ? _neonPink : _neonCyan, slab.parent, false);
            Vector3 underLocal = new Vector3(s * (halfWidth - 0.3f), -SlabThickness * 0.5f - 0.05f, zOffset);
            Cube("Under Neon", center + rotation * underLocal, rotation, new Vector3(0.12f, 0.08f, length), _neonPurple, slab.parent, false);
        }
    }

    /// <summary>A jump hump: a ramp up and a ramp down meeting at a ridge, so it can be driven from either side.</summary>
    private static void BuildHump(Vector3 start, Vector3 dir, float slopeLength, float rise, float width)
    {
        float horizontal = Mathf.Sqrt(slopeLength * slopeLength - rise * rise);
        GameObject up = BuildRamp("Jump Up", start, dir, slopeLength, rise, width, _deck, _propsRoot);
        GameObject down = BuildRamp("Jump Down", start + dir * horizontal * 2f, -dir, slopeLength, rise, width, _deck, _propsRoot);
        foreach (GameObject ramp in new[] { up, down })
        {
            for (int s = -1; s <= 1; s += 2)
            {
                Vector3 local = new Vector3(s * (width * 0.5f - 0.1f), SlabThickness * 0.5f + 0.04f, 0f);
                Cube("Jump Neon", ramp.transform.position + ramp.transform.rotation * local, ramp.transform.rotation,
                    new Vector3(0.18f, 0.06f, slopeLength), _neonCyan, _propsRoot, false);
            }
        }
        PointLight("Jump Light", start + dir * horizontal + Vector3.up * 4f, CyanColor, 3f, 14f, _lightsRoot);
    }

    // ------------------------------------------------------------------ Garage, plazas

    private static void BuildGarage()
    {
        Transform root = new GameObject("Garage").transform;
        root.SetParent(_cityRoot, false);
        Rect interior = BlockInterior(0, 0);
        float x0 = interior.xMin + 35f, x1 = interior.xMax, z0 = interior.yMin + 0.5f, z1 = interior.yMin + 22f;
        const float h = 7f, t = 0.8f;
        Box("Garage Back", new Vector3(x0, 0f, z0), new Vector3(x0 + t, h, z1), _concrete, root, true);
        Box("Garage North", new Vector3(x0, 0f, z1 - t), new Vector3(x1, h, z1), _concrete, root, true);
        Box("Garage South", new Vector3(x0, 0f, z0), new Vector3(x1, h, z0 + t), _concrete, root, true);
        Box("Garage Roof", new Vector3(x0, h, z0), new Vector3(x1, h + 0.6f, z1), _concrete, root, true);

        float zc = (z0 + z1) * 0.5f;
        Box("Ceiling Neon", new Vector3(x0 + 1f, h - 0.25f, z0 + 3f), new Vector3(x1 - 0.5f, h - 0.1f, z0 + 3.3f), _neonPink, root, false);
        Box("Ceiling Neon", new Vector3(x0 + 1f, h - 0.25f, z1 - 3.3f), new Vector3(x1 - 0.5f, h - 0.1f, z1 - 3f), _neonCyan, root, false);
        Box("Door Neon", new Vector3(x1 - 0.2f, 0f, z0 + t), new Vector3(x1 + 0.1f, h, z0 + t + 0.3f), _neonPink, root, false);
        Box("Door Neon", new Vector3(x1 - 0.2f, 0f, z1 - t - 0.3f), new Vector3(x1 + 0.1f, h, z1 - t), _neonPink, root, false);
        Box("Door Neon", new Vector3(x1 - 0.2f, h - 0.3f, z0 + t), new Vector3(x1 + 0.1f, h, z1 - t), _neonPink, root, false);
        Box("Floor Stripe", new Vector3(x0 + 4f, 0.06f, zc - 2.6f), new Vector3(x1, 0.08f, zc - 2.4f), _neonAmber, root, false);
        Box("Floor Stripe", new Vector3(x0 + 4f, 0.06f, zc + 2.4f), new Vector3(x1, 0.08f, zc + 2.6f), _neonAmber, root, false);

        GameObject sign = Cube("Garage Sign", new Vector3(x1 + 0.4f, h + 2.4f, zc), Quaternion.LookRotation(Vector3.right),
            new Vector3(16f, 3.4f, 0.4f), _adMats[0], root, false);
        sign.AddComponent<Hologram>().ScrollSpeed = new Vector2(0.04f, 0f);

        PointLight("Garage Light", new Vector3(x0 + 10f, 5.5f, z0 + 5f), PinkColor, 4f, 18f, _lightsRoot);
        PointLight("Garage Light", new Vector3(x0 + 10f, 5.5f, z1 - 5f), CyanColor, 4f, 18f, _lightsRoot);
        PointLight("Garage Light", new Vector3(x1 - 4f, 5.5f, zc), WhiteColor, 3f, 16f, _lightsRoot);
    }

    private static Vector3 GarageStart()
    {
        Rect interior = BlockInterior(0, 0);
        return new Vector3(interior.xMax - 9f, 0.42f, interior.yMin + 11.25f);
    }

    private static void BuildPlazaFeatures()
    {
        foreach (Vector2Int plaza in StatuePlazas)
        {
            Vector3 c = BlockCenter(plaza.x, plaza.y);
            Cube("Statue Base", c + Vector3.up * 0.6f, Quaternion.identity, new Vector3(6f, 1.2f, 6f), _concrete, _propsRoot, true);
            Cube("Statue Base Neon", c + Vector3.up * 1.22f, Quaternion.identity, new Vector3(6.2f, 0.08f, 6.2f), _neonPink, _propsRoot, false);
            Material[] mats = { _neonCyan, _neonPink, _neonPurple };
            float[] sizes = { 3.2f, 2.3f, 1.4f };
            for (int i = 0; i < 3; i++)
            {
                GameObject piece = Cube("Holo Statue", c + Vector3.up * (4f + i * 3f), Quaternion.Euler(45f, 0f, 45f), Vector3.one * sizes[i], mats[i], _propsRoot, false, false);
                Hologram holo = piece.AddComponent<Hologram>();
                holo.ScrollSpeed = Vector2.zero;
                holo.SpinSpeed = (i % 2 == 0 ? 1f : -1f) * (25f + i * 15f);
            }
            Cube("Data Column", c + Vector3.up * 9f, Quaternion.identity, new Vector3(0.5f, 18f, 0.5f), _neonCyan, _propsRoot, false);
            PointLight("Plaza Light", c + Vector3.up * 5f, PinkColor, 5f, 26f, _lightsRoot);
            PointLight("Plaza Light", c + Vector3.up * 11f, CyanColor, 4f, 26f, _lightsRoot);
            BuildHump(c + new Vector3(-7f, 0f, 17f), Vector3.right, 7f, 1.9f, 7f);
            _dropOffs.Add(c + new Vector3(-16f, 0f, -16f));
        }

        foreach (Vector2Int plaza in new[] { ExpresswayFrom, ExpresswayTo })
        {
            Vector3 c = BlockCenter(plaza.x, plaza.y);
            PointLight("Plaza Light", c + new Vector3(15f, 6f, -15f), PurpleColor, 4f, 24f, _lightsRoot);
            PointLight("Plaza Light", c + new Vector3(-15f, 6f, 15f), CyanColor, 4f, 24f, _lightsRoot);
            _dropOffs.Add(c + new Vector3(17f, 0f, -17f));
        }
    }

    private static void CollectRoadDropOffs()
    {
        for (int line = 0; line <= N; line++)
        {
            for (int seg = 0; seg < N; seg++)
            {
                float c = line * S, mid = (seg + 0.5f) * S;
                for (int side = -1; side <= 1; side += 2)
                {
                    if (Chance(0.28f)) _dropOffs.Add(new Vector3(c + side * 5f, 0f, mid));
                    if (Chance(0.28f)) _dropOffs.Add(new Vector3(mid, 0f, c + side * 5f));
                }
            }
        }
    }

    // ------------------------------------------------------------------ Game objects

    private static void BuildGame(CarTuning carTuning, GameTuning gameTuning)
    {
        CarController car = BuildPlayerCar(carTuning, out CarVisuals visuals);

        GameObject game = new GameObject("Game");
        ShiftManager shift = game.AddComponent<ShiftManager>();
        shift.Tuning = gameTuning;
        shift.Car = car;

        TrafficSystem traffic = game.AddComponent<TrafficSystem>();
        traffic.Tuning = gameTuning;
        traffic.Shift = shift;
        traffic.Player = car.transform;
        traffic.GridSize = N;
        traffic.Spacing = S;
        traffic.RoadWidth = RoadW;
        traffic.LaneOffset = LaneOffset;
        traffic.Origin = Vector3.zero;
        Transform templateRoot = new GameObject("Traffic Templates").transform;
        templateRoot.SetParent(game.transform, false);
        traffic.Templates = new TrafficCar[4];
        for (int i = 0; i < 4; i++)
        {
            traffic.Templates[i] = BuildTrafficTemplate(i, templateRoot);
        }

        CrashDetector crash = car.gameObject.AddComponent<CrashDetector>();
        crash.Shift = shift;
        crash.Tuning = gameTuning;
        NearMissDetector nearMiss = car.gameObject.AddComponent<NearMissDetector>();
        nearMiss.Traffic = traffic;
        nearMiss.Tuning = gameTuning;

        GameHUD hud = game.AddComponent<GameHUD>();
        hud.Shift = shift;
        hud.Car = car;
        hud.Crashes = crash;
        hud.NearMisses = nearMiss;
        car.gameObject.AddComponent<TouchCarInput>().Hud = hud;

        SfxPlayer sfx = game.AddComponent<SfxPlayer>();
        sfx.Shift = shift;
        sfx.Crashes = crash;
        sfx.NearMisses = nearMiss;
        car.gameObject.AddComponent<GameAudio>().Car = car;

        // Drop-off points.
        Transform dropRoot = new GameObject("Drop-offs").transform;
        List<DropOffPoint> points = new List<DropOffPoint>();
        for (int i = 0; i < _dropOffs.Count; i++)
        {
            GameObject go = new GameObject("Drop-off " + i);
            go.transform.SetParent(dropRoot, false);
            go.transform.position = _dropOffs[i];
            BoxCollider trigger = go.AddComponent<BoxCollider>();
            trigger.isTrigger = true;
            trigger.center = new Vector3(0f, 3f, 0f);
            trigger.size = new Vector3(9f, 6f, 9f);
            DropOffPoint point = go.AddComponent<DropOffPoint>();
            point.Shift = shift;
            points.Add(point);
        }
        shift.DropOffs = points.ToArray();
        shift.Beacon = BuildBeacon();

        DeliveryArrow arrow = BuildArrow();
        arrow.Shift = shift;
        arrow.Car = car.transform;

        // Post-processing.
        GameObject volumeObject = new GameObject("Global Volume");
        Volume volume = volumeObject.AddComponent<Volume>();
        volume.isGlobal = true;
        volume.priority = 10f;
        volume.sharedProfile = CreatePostProfile();

        // Camera.
        GameObject cameraObject = new GameObject("Main Camera");
        cameraObject.tag = "MainCamera";
        Camera camera = cameraObject.AddComponent<Camera>();
        camera.fieldOfView = 62f;
        camera.nearClipPlane = 0.5f;
        camera.farClipPlane = 1400f;
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = FogColor;
        camera.allowHDR = true;
        UniversalAdditionalCameraData cameraData = camera.GetUniversalAdditionalCameraData();
        cameraData.renderPostProcessing = true;
        cameraData.antialiasing = AntialiasingMode.SubpixelMorphologicalAntiAliasing;
        cameraData.antialiasingQuality = AntialiasingQuality.High;
        cameraObject.AddComponent<AudioListener>();
        Vector3 start = GarageStart();
        cameraObject.transform.position = start + new Vector3(-7f, 2.2f, 0f);
        ChaseCamera chase = cameraObject.AddComponent<ChaseCamera>();
        chase.Target = car.transform;
        chase.Tuning = carTuning;
        CameraFX fx = cameraObject.AddComponent<CameraFX>();
        fx.Car = car;
        fx.Crashes = crash;
        fx.PostVolume = volume;

        // Rain.
        GameObject rainObject = new GameObject("Rain");
        rainObject.AddComponent<ParticleSystem>();
        rainObject.GetComponent<ParticleSystemRenderer>().sharedMaterial = _rain;
        rainObject.AddComponent<RainFX>().Follow = cameraObject.transform;

        Selection.activeGameObject = car.gameObject;
        _ = visuals;
    }

    private static CarController BuildPlayerCar(CarTuning tuning, out CarVisuals visuals)
    {
        GameObject root = new GameObject("Player Car");
        root.transform.SetPositionAndRotation(GarageStart(), Quaternion.Euler(0f, 90f, 0f));
        BoxCollider collider = root.AddComponent<BoxCollider>();
        collider.size = new Vector3(2f, 0.8f, 4.2f);
        CarController controller = root.AddComponent<CarController>();
        controller.Tuning = tuning;
        root.GetComponent<Rigidbody>().mass = 1200f;
        root.AddComponent<KeyboardCarInput>();

        Transform body = new GameObject("Body").transform;
        body.SetParent(root.transform, false);

        Transform[] front, rear;
        Renderer tailRenderer;
        int tailMaterialIndex;
        float wheelRadius;
        bool modelCar = TryBuildModelCar(body, out front, out rear, out tailRenderer, out tailMaterialIndex, out wheelRadius);
        if (modelCar)
        {
            // The modelled car has a taller cabin: same collider bottom, higher top.
            collider.size = new Vector3(1.95f, 1.05f, 4.3f);
            collider.center = new Vector3(0f, 0.125f, 0f);
        }
        else
        {
            BuildBoxCar(body, out front, out rear, out tailRenderer);
            tailMaterialIndex = -1;
            wheelRadius = 0.36f;
        }

        Light underglow = AddLight(body, "Underglow", UnityEngine.LightType.Point, new Vector3(0f, -0.35f, 0f), Vector3.zero, CyanColor, 3f, 7f);
        float beamY = modelCar ? 0.15f : 0f;
        AddLight(body, "Headlight Beam", UnityEngine.LightType.Spot, new Vector3(-0.55f, beamY, 2.2f), new Vector3(8f, 0f, 0f), new Color(0.85f, 0.9f, 1f), 6f, 45f).spotAngle = 55f;
        AddLight(body, "Headlight Beam", UnityEngine.LightType.Spot, new Vector3(0.55f, beamY, 2.2f), new Vector3(8f, 0f, 0f), new Color(0.85f, 0.9f, 1f), 6f, 45f).spotAngle = 55f;

        TrailRenderer left = MakeTrail(root.transform, new Vector3(-0.78f, -0.08f, -2.2f), PinkColor, CyanColor);
        TrailRenderer right = MakeTrail(root.transform, new Vector3(0.78f, -0.08f, -2.2f), CyanColor, PinkColor);

        visuals = root.AddComponent<CarVisuals>();
        visuals.Body = body;
        visuals.FrontWheels = front;
        visuals.RearWheels = rear;
        visuals.Trails = new[] { left, right };
        visuals.Underglow = underglow;
        visuals.TailLights = tailRenderer;
        visuals.TailLightMaterialIndex = tailMaterialIndex;
        visuals.WheelRadius = wheelRadius;
        return controller;
    }

    /// <summary>
    /// Places the Blender-made car (Assets/Models/PlayerCar.fbx) under the body, swaps its imported materials for the
    /// game's URP materials by name, and wraps each wheel in a pivot that CarVisuals spins and steers.
    /// Returns false (and builds nothing) when the model file is missing.
    /// </summary>
    private static bool TryBuildModelCar(Transform body, out Transform[] front, out Transform[] rear, out Renderer tailRenderer, out int tailMaterialIndex, out float wheelRadius)
    {
        front = new Transform[2];
        rear = new Transform[2];
        tailRenderer = null;
        tailMaterialIndex = -1;
        wheelRadius = 0.37f;
        GameObject model = AssetDatabase.LoadAssetAtPath<GameObject>(PlayerCarModelPath);
        if (model == null)
        {
            Debug.LogWarning("Neon Courier: " + PlayerCarModelPath + " not found, using the box car. Run tools/blender/make_player_car.py to make it.");
            return false;
        }

        // A plain copy, not a prefab instance, so the wheels can be re-parented under pivots.
        GameObject instance = Object.Instantiate(model, body, false);
        instance.name = "Car Model";
        instance.transform.localPosition = new Vector3(0f, -0.4f, 0f); // model origin is the ground; car root sits 0.4 m up

        foreach (Renderer renderer in instance.GetComponentsInChildren<Renderer>())
        {
            Material[] materials = renderer.sharedMaterials;
            for (int i = 0; i < materials.Length; i++)
            {
                string name = materials[i] != null ? materials[i].name : "";
                Material replacement = ModelMaterial(name);
                if (replacement != null) materials[i] = replacement;
                if (name.Contains("TailLight"))
                {
                    tailRenderer = renderer;
                    tailMaterialIndex = i;
                }
            }
            renderer.sharedMaterials = materials;
        }

        string[] names = { "Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR" };
        for (int i = 0; i < names.Length; i++)
        {
            Transform wheel = FindDeep(instance.transform, names[i]);
            if (wheel == null)
            {
                Debug.LogError("Neon Courier: " + names[i] + " missing from " + PlayerCarModelPath + "; wheels will not turn.");
                continue;
            }
            Transform pivot = new GameObject(names[i] + " Pivot").transform;
            pivot.SetParent(body, false);
            pivot.position = wheel.position;
            wheel.SetParent(pivot, true);
            if (i < 2) front[i] = pivot;
            else rear[i - 2] = pivot;
        }
        return true;
    }

    private static Material ModelMaterial(string importedName)
    {
        if (importedName.Contains("CarPaint")) return _carBody;
        if (importedName.Contains("CarGlass")) return _glass;
        if (importedName.Contains("CarTrim")) return _carTrim;
        if (importedName.Contains("NeonCyan")) return _neonCyan;
        if (importedName.Contains("NeonPink")) return _neonPink;
        if (importedName.Contains("Headlight")) return _neonWhite;
        if (importedName.Contains("TailLight")) return _tailRed;
        if (importedName.Contains("Rubber")) return _rubber;
        if (importedName.Contains("Rim")) return _rim;
        return null;
    }

    private static Transform FindDeep(Transform parent, string name)
    {
        foreach (Transform child in parent.GetComponentsInChildren<Transform>(true))
        {
            if (child.name == name) return child;
        }
        return null;
    }

    /// <summary>The original box-built car, used when the Blender model is missing.</summary>
    private static void BuildBoxCar(Transform body, out Transform[] front, out Transform[] rear, out Renderer tailRenderer)
    {
        Part(PrimitiveType.Cube, "Chassis", body, new Vector3(0f, -0.12f, 0f), Vector3.zero, new Vector3(2f, 0.42f, 4.3f), _carBody);
        Part(PrimitiveType.Cube, "Hood", body, new Vector3(0f, 0.12f, 1.35f), new Vector3(8f, 0f, 0f), new Vector3(1.9f, 0.2f, 1.4f), _carBody);
        Part(PrimitiveType.Cube, "Cabin", body, new Vector3(0f, 0.3f, -0.35f), Vector3.zero, new Vector3(1.6f, 0.44f, 1.9f), _glass);
        Part(PrimitiveType.Cube, "Roof", body, new Vector3(0f, 0.53f, -0.4f), Vector3.zero, new Vector3(1.5f, 0.06f, 1.5f), _carBody);
        Part(PrimitiveType.Cube, "Rear Deck", body, new Vector3(0f, 0.12f, -1.6f), Vector3.zero, new Vector3(1.95f, 0.2f, 1f), _carBody);
        Part(PrimitiveType.Cube, "Spoiler Post", body, new Vector3(-0.6f, 0.32f, -1.95f), Vector3.zero, new Vector3(0.08f, 0.3f, 0.12f), _carBody);
        Part(PrimitiveType.Cube, "Spoiler Post", body, new Vector3(0.6f, 0.32f, -1.95f), Vector3.zero, new Vector3(0.08f, 0.3f, 0.12f), _carBody);
        Part(PrimitiveType.Cube, "Spoiler", body, new Vector3(0f, 0.48f, -2f), Vector3.zero, new Vector3(1.9f, 0.06f, 0.45f), _carBody);
        Part(PrimitiveType.Cube, "Wing Neon", body, new Vector3(0f, 0.515f, -2f), Vector3.zero, new Vector3(1.9f, 0.02f, 0.06f), _neonPink);
        Part(PrimitiveType.Cube, "Side Neon", body, new Vector3(-1.01f, -0.12f, 0f), Vector3.zero, new Vector3(0.04f, 0.05f, 3.6f), _neonCyan);
        Part(PrimitiveType.Cube, "Side Neon", body, new Vector3(1.01f, -0.12f, 0f), Vector3.zero, new Vector3(0.04f, 0.05f, 3.6f), _neonCyan);
        Part(PrimitiveType.Cube, "Headlight", body, new Vector3(-0.6f, 0f, 2.16f), Vector3.zero, new Vector3(0.5f, 0.08f, 0.05f), _neonWhite);
        Part(PrimitiveType.Cube, "Headlight", body, new Vector3(0.6f, 0f, 2.16f), Vector3.zero, new Vector3(0.5f, 0.08f, 0.05f), _neonWhite);
        GameObject tail = Part(PrimitiveType.Cube, "Tail Lights", body, new Vector3(0f, 0.05f, -2.16f), Vector3.zero, new Vector3(1.8f, 0.08f, 0.05f), _tailRed);
        Part(PrimitiveType.Cube, "Underglow Strip", body, new Vector3(0f, -0.32f, 0f), Vector3.zero, new Vector3(1.5f, 0.02f, 3.5f), _neonCyan);

        front = new Transform[2];
        rear = new Transform[2];
        int f = 0, r = 0;
        foreach (Vector3 position in new[] { new Vector3(-1f, -0.04f, 1.4f), new Vector3(1f, -0.04f, 1.4f), new Vector3(-1f, -0.04f, -1.4f), new Vector3(1f, -0.04f, -1.4f) })
        {
            Transform pivot = new GameObject("Wheel").transform;
            pivot.SetParent(body, false);
            pivot.localPosition = position;
            Part(PrimitiveType.Cylinder, "Tire", pivot, Vector3.zero, new Vector3(0f, 0f, 90f), new Vector3(0.72f, 0.14f, 0.72f), _rubber);
            Part(PrimitiveType.Cube, "Hub", pivot, new Vector3(Mathf.Sign(position.x) * 0.15f, 0f, 0f), Vector3.zero, new Vector3(0.04f, 0.5f, 0.12f), _neonCyan);
            if (position.z > 0f) front[f++] = pivot;
            else rear[r++] = pivot;
        }

        tailRenderer = tail.GetComponent<Renderer>();
    }

    private static TrailRenderer MakeTrail(Transform parent, Vector3 localPosition, Color head, Color tail)
    {
        GameObject go = new GameObject("Light Trail");
        go.transform.SetParent(parent, false);
        go.transform.localPosition = localPosition;
        TrailRenderer trail = go.AddComponent<TrailRenderer>();
        trail.sharedMaterial = _trail;
        trail.time = 0.1f;
        trail.minVertexDistance = 0.2f;
        trail.widthMultiplier = 0.24f;
        trail.widthCurve = AnimationCurve.Linear(0f, 1f, 1f, 0f);
        Gradient gradient = new Gradient();
        gradient.SetKeys(
            new[] { new GradientColorKey(head, 0f), new GradientColorKey(tail, 1f) },
            new[] { new GradientAlphaKey(1f, 0f), new GradientAlphaKey(0f, 1f) });
        trail.colorGradient = gradient;
        trail.numCapVertices = 2;
        trail.alignment = LineAlignment.View;
        trail.shadowCastingMode = ShadowCastingMode.Off;
        trail.receiveShadows = false;
        return trail;
    }

    private static TrafficCar BuildTrafficTemplate(int index, Transform parent)
    {
        GameObject root = new GameObject("Traffic Car " + index);
        root.transform.SetParent(parent, false);
        BoxCollider collider = root.AddComponent<BoxCollider>();
        collider.center = new Vector3(0f, 0.75f, 0f);
        collider.size = new Vector3(2f, 1.4f, 4.4f);
        TrafficCar car = root.AddComponent<TrafficCar>();
        Rigidbody body = root.GetComponent<Rigidbody>();
        body.isKinematic = true;
        body.useGravity = false;

        Transform t = root.transform;
        Material paint = _trafficBodies[index % _trafficBodies.Length];
        Material strip = _neonSet[index % 3];
        Part(PrimitiveType.Cube, "Body", t, new Vector3(0f, 0.55f, 0f), Vector3.zero, new Vector3(2f, 0.7f, 4.4f), paint);
        Part(PrimitiveType.Cube, "Cabin", t, new Vector3(0f, 1.12f, -0.25f), Vector3.zero, new Vector3(1.7f, 0.55f, 2.2f), _glass);
        Part(PrimitiveType.Cube, "Headlight", t, new Vector3(-0.6f, 0.6f, 2.21f), Vector3.zero, new Vector3(0.5f, 0.12f, 0.05f), _neonWhite);
        Part(PrimitiveType.Cube, "Headlight", t, new Vector3(0.6f, 0.6f, 2.21f), Vector3.zero, new Vector3(0.5f, 0.12f, 0.05f), _neonWhite);
        Part(PrimitiveType.Cube, "Tail Light", t, new Vector3(-0.6f, 0.65f, -2.21f), Vector3.zero, new Vector3(0.5f, 0.12f, 0.05f), _tailRedStatic);
        Part(PrimitiveType.Cube, "Tail Light", t, new Vector3(0.6f, 0.65f, -2.21f), Vector3.zero, new Vector3(0.5f, 0.12f, 0.05f), _tailRedStatic);
        Part(PrimitiveType.Cube, "Side Neon", t, new Vector3(-1.01f, 0.4f, 0f), Vector3.zero, new Vector3(0.04f, 0.06f, 4f), strip);
        Part(PrimitiveType.Cube, "Side Neon", t, new Vector3(1.01f, 0.4f, 0f), Vector3.zero, new Vector3(0.04f, 0.06f, 4f), strip);
        if (index == 3)
        {
            Part(PrimitiveType.Cube, "Roof Sign", t, new Vector3(0f, 1.55f, -0.2f), Vector3.zero, new Vector3(0.9f, 0.3f, 0.4f), _neonPurple);
        }
        foreach (Vector3 p in new[] { new Vector3(-0.95f, 0.36f, 1.45f), new Vector3(0.95f, 0.36f, 1.45f), new Vector3(-0.95f, 0.36f, -1.45f), new Vector3(0.95f, 0.36f, -1.45f) })
        {
            Part(PrimitiveType.Cylinder, "Wheel", t, p, new Vector3(0f, 0f, 90f), new Vector3(0.72f, 0.12f, 0.72f), _rubber);
        }
        root.SetActive(false);
        return car;
    }

    private static Transform BuildBeacon()
    {
        GameObject root = new GameObject("Delivery Beacon");
        GameObject beam = Part(PrimitiveType.Cylinder, "Beam", root.transform, new Vector3(0f, 70f, 0f), Vector3.zero, new Vector3(2.2f, 70f, 2.2f), _beamAmber);
        GameObject core = Part(PrimitiveType.Cylinder, "Core", root.transform, new Vector3(0f, 70f, 0f), Vector3.zero, new Vector3(0.7f, 70.2f, 0.7f), _beamCore);
        GameObject ring = Part(PrimitiveType.Cylinder, "Ring", root.transform, new Vector3(0f, 0.07f, 0f), Vector3.zero, new Vector3(11f, 0.02f, 11f), _neonAmber);
        foreach (GameObject go in new[] { beam, core, ring })
        {
            go.GetComponent<Renderer>().shadowCastingMode = ShadowCastingMode.Off;
        }
        Light light = AddLight(root.transform, "Beacon Light", UnityEngine.LightType.Point, new Vector3(0f, 3f, 0f), Vector3.zero, AmberColor, 6f, 28f);
        BeaconPulse pulse = root.AddComponent<BeaconPulse>();
        pulse.Ring = ring.transform;
        pulse.BeaconLight = light;
        root.SetActive(false);
        return root.transform;
    }

    private static DeliveryArrow BuildArrow()
    {
        GameObject root = new GameObject("Delivery Arrow");
        root.transform.position = GarageStart() + Vector3.up * 3.4f;
        Transform visual = new GameObject("Visual").transform;
        visual.SetParent(root.transform, false);
        // Two chevrons pointing along +Z.
        for (int i = 0; i < 2; i++)
        {
            float z = i * -0.75f;
            float scale = i == 0 ? 1f : 0.7f;
            Part(PrimitiveType.Cube, "Chevron", visual, new Vector3(-0.4f * scale, 0f, 0.2f * scale + z), new Vector3(0f, 38.7f, 0f), new Vector3(0.3f * scale, 0.15f, 1.3f * scale), _neonAmber);
            Part(PrimitiveType.Cube, "Chevron", visual, new Vector3(0.4f * scale, 0f, 0.2f * scale + z), new Vector3(0f, -38.7f, 0f), new Vector3(0.3f * scale, 0.15f, 1.3f * scale), _neonAmber);
        }
        foreach (Renderer renderer in visual.GetComponentsInChildren<Renderer>())
        {
            renderer.shadowCastingMode = ShadowCastingMode.Off;
        }
        return root.AddComponent<DeliveryArrow>();
    }

    // ------------------------------------------------------------------ Post-processing and reflections

    private static VolumeProfile CreatePostProfile()
    {
        VolumeProfile profile = ScriptableObject.CreateInstance<VolumeProfile>();
        AssetDatabase.CreateAsset(profile, GenRoot + "/NeonPost.asset");

        Bloom bloom = AddOverride<Bloom>(profile);
        bloom.threshold.Override(0.95f);
        bloom.intensity.Override(1.35f);
        bloom.scatter.Override(0.72f);
        bloom.highQualityFiltering.Override(true);

        Tonemapping tonemapping = AddOverride<Tonemapping>(profile);
        tonemapping.mode.Override(TonemappingMode.ACES);

        ColorAdjustments color = AddOverride<ColorAdjustments>(profile);
        color.postExposure.Override(0.35f);
        color.contrast.Override(18f);
        color.saturation.Override(22f);

        WhiteBalance balance = AddOverride<WhiteBalance>(profile);
        balance.temperature.Override(-10f);
        balance.tint.Override(12f);

        Vignette vignette = AddOverride<Vignette>(profile);
        vignette.intensity.Override(0.33f);
        vignette.smoothness.Override(0.45f);
        vignette.color.Override(new Color(0.05f, 0f, 0.08f));

        ChromaticAberration aberration = AddOverride<ChromaticAberration>(profile);
        aberration.intensity.Override(0.06f);

        LensDistortion distortion = AddOverride<LensDistortion>(profile);
        distortion.intensity.Override(0f);

        FilmGrain grain = AddOverride<FilmGrain>(profile);
        grain.type.Override(FilmGrainLookup.Thin1);
        grain.intensity.Override(0.18f);

        EditorUtility.SetDirty(profile);
        return profile;
    }

    private static T AddOverride<T>(VolumeProfile profile) where T : VolumeComponent
    {
        T component = profile.Add<T>(false);
        component.name = typeof(T).Name;
        component.hideFlags = HideFlags.HideInInspector | HideFlags.HideInHierarchy;
        AssetDatabase.AddObjectToAsset(component, profile);
        return component;
    }

    private static void CreateProbes()
    {
        Transform root = new GameObject("Reflection Probes").transform;
        const int count = 4;
        float span = CityMax / count;
        for (int i = 0; i < count; i++)
        {
            for (int j = 0; j < count; j++)
            {
                GameObject go = new GameObject($"Probe {i}_{j}");
                go.transform.SetParent(root, false);
                go.transform.position = new Vector3((i + 0.5f) * span, 5f, (j + 0.5f) * span);
                ReflectionProbe probe = go.AddComponent<ReflectionProbe>();
                probe.mode = ReflectionProbeMode.Custom;
                probe.boxProjection = true;
                probe.size = new Vector3(span + 10f, 70f, span + 10f);
                probe.center = new Vector3(0f, 25f, 0f);
                probe.resolution = 128;
                probe.hdr = true;
                probe.blendDistance = 8f;
                probe.clearFlags = ReflectionProbeClearFlags.SolidColor;
                probe.backgroundColor = FogColor;
                probe.renderDynamicObjects = false;
                _probes.Add(probe);
            }
        }
    }

    // Bakes each probe to a cubemap file and assigns it. If baking fails the game still runs, just without wet reflections.
    private static void BakeProbes()
    {
        for (int i = 0; i < _probes.Count; i++)
        {
            Progress($"Reflection probe {i + 1}/{_probes.Count}", 0.75f + 0.24f * i / _probes.Count);
            string path = $"{GenRoot}/Probes/Probe_{i}.exr";
            try
            {
                if (Lightmapping.BakeReflectionProbe(_probes[i], path))
                {
                    AssetDatabase.ImportAsset(path);
                    _probes[i].customBakedTexture = AssetDatabase.LoadAssetAtPath<Texture>(path);
                }
                else
                {
                    Debug.LogWarning("Neon Courier: reflection probe bake returned false for " + path);
                }
            }
            catch (System.Exception e)
            {
                Debug.LogWarning("Neon Courier: reflection probe bake failed (" + e.Message + "). The game still works without wet reflections.");
                return;
            }
        }
    }

    private static void AddSceneToBuildSettings()
    {
        List<EditorBuildSettingsScene> scenes = new List<EditorBuildSettingsScene>(EditorBuildSettings.scenes);
        scenes.RemoveAll(s => s.path == ScenePath);
        scenes.Insert(0, new EditorBuildSettingsScene(ScenePath, true));
        EditorBuildSettings.scenes = scenes.ToArray();
    }

    // ------------------------------------------------------------------ Materials and textures

    private static void CreateMaterials()
    {
        MakeWindowTextures(out Texture2D windowAlbedo, out Texture2D windowEmission);
        _facade = Lit("Facade", Color.white, 0.6f, 0.3f, windowAlbedo, windowEmission, Color.white * 1.4f);
        _roof = Lit("Roof", new Color(0.035f, 0.035f, 0.05f), 0.35f, 0f);

        MakeAsphaltTextures(out Texture2D asphaltAlbedo, out Texture2D asphaltGloss);
        _asphalt = Lit("Asphalt", Color.white, 1f, 0f, asphaltAlbedo);
        _asphalt.SetTexture("_MetallicGlossMap", asphaltGloss);
        _asphalt.EnableKeyword("_METALLICSPECGLOSSMAP");
        EditorUtility.SetDirty(_asphalt);

        _deck = Lit("Deck", new Color(0.07f, 0.07f, 0.09f), 0.85f, 0.1f);
        _pavement = Lit("Pavement", Color.white, 0.78f, 0f, MakePavementTexture());
        MakePlazaTextures(out Texture2D plazaAlbedo, out Texture2D plazaEmission);
        _plaza = Lit("Plaza", Color.white, 0.88f, 0.1f, plazaAlbedo, plazaEmission, CyanColor * 1.3f);
        _lineWhite = Lit("Lane Line", new Color(0.8f, 0.82f, 0.85f), 0.6f, 0f, null, null, new Color(0.35f, 0.37f, 0.4f));
        _lineEdge = Lit("Road Edge", new Color(0.6f, 0.9f, 1f), 0.6f, 0f, null, null, CyanColor * 0.9f);
        _concrete = Lit("Concrete", new Color(0.1f, 0.1f, 0.13f), 0.55f, 0f);
        _glass = Lit("Car Glass", new Color(0.02f, 0.03f, 0.06f), 0.95f, 0.6f, null, null, new Color(0.02f, 0.12f, 0.18f));

        _neonPink = Neon("Neon Pink", PinkColor, 5.5f);
        _neonCyan = Neon("Neon Cyan", CyanColor, 5f);
        _neonPurple = Neon("Neon Purple", PurpleColor, 5f);
        _neonWhite = Neon("Neon White", WhiteColor, 6f);
        _neonAmber = Neon("Neon Amber", AmberColor, 6f);
        _beamAmber = Neon("Beacon Beam", AmberColor, 4f);
        _beamCore = Neon("Beacon Core", new Color(1f, 0.7f, 0.3f), 14f);
        _tailRed = Neon("Tail Light Player", new Color(1f, 0.05f, 0.08f), 2.5f);
        _tailRedStatic = Neon("Tail Light Traffic", new Color(1f, 0.05f, 0.08f), 4f);
        _neonSet = new[] { _neonPink, _neonCyan, _neonPurple, _neonWhite };

        _carBody = Lit("Car Paint", new Color(0.16f, 0.05f, 0.32f), 0.88f, 0.7f);
        _rubber = Lit("Rubber", new Color(0.02f, 0.02f, 0.025f), 0.3f, 0f);
        _carTrim = Lit("Car Trim", new Color(0.015f, 0.015f, 0.02f), 0.45f, 0f);
        _rim = Lit("Wheel Rim", new Color(0.35f, 0.36f, 0.4f), 0.8f, 1f);
        _trafficBodies = new[]
        {
            Lit("Traffic Gunmetal", new Color(0.1f, 0.1f, 0.12f), 0.8f, 0.6f),
            Lit("Traffic Red", new Color(0.25f, 0.03f, 0.05f), 0.8f, 0.6f),
            Lit("Traffic Navy", new Color(0.03f, 0.08f, 0.2f), 0.8f, 0.6f),
            Lit("Traffic Pearl", new Color(0.4f, 0.38f, 0.42f), 0.85f, 0.5f),
        };

        _trail = Additive("Light Trail", Color.white * 3f);
        _rain = Additive("Rain", new Color(0.8f, 0.9f, 1f, 1f) * 1.2f);

        Color[] signColors = { PinkColor, CyanColor, PurpleColor, WhiteColor };
        for (int g = 0; g < 4; g++)
        {
            Texture2D glyphs = MakeGlyphTexture(g);
            for (int c = 0; c < signColors.Length; c++)
            {
                _signMats.Add(Lit($"Sign {g}_{c}", Color.white, 0.4f, 0f, glyphs, glyphs, signColors[c] * 4f));
                _signColors.Add(signColors[c]);
            }
        }
        for (int a = 0; a < 3; a++)
        {
            Texture2D ad = MakeAdTexture(a);
            _adMats.Add(Lit($"Holo Ad {a}_Pink", Color.white, 0.4f, 0f, ad, ad, PinkColor * 3.5f));
            _adMats.Add(Lit($"Holo Ad {a}_Cyan", Color.white, 0.4f, 0f, ad, ad, CyanColor * 3.5f));
        }
        AssetDatabase.SaveAssets();
    }

    private static Material Lit(string name, Color baseColor, float smoothness, float metallic, Texture baseMap = null, Texture emissionMap = null, Color? emission = null)
    {
        Material m = new Material(_litShader);
        m.SetColor("_BaseColor", baseColor);
        if (baseMap != null) m.SetTexture("_BaseMap", baseMap);
        m.SetFloat("_Smoothness", smoothness);
        m.SetFloat("_Metallic", metallic);
        if (emission.HasValue)
        {
            m.EnableKeyword("_EMISSION");
            m.SetColor("_EmissionColor", emission.Value);
            if (emissionMap != null) m.SetTexture("_EmissionMap", emissionMap);
            m.globalIlluminationFlags = MaterialGlobalIlluminationFlags.None;
        }
        m.enableInstancing = true;
        return SaveMaterial(m, name);
    }

    private static Material Neon(string name, Color color, float intensity)
    {
        return Lit(name, new Color(0.02f, 0.02f, 0.02f), 0.5f, 0f, null, null, color * intensity);
    }

    // Additive transparent particle material, set up by hand because no material inspector runs here.
    private static Material Additive(string name, Color color)
    {
        Material m = new Material(FindShader("Universal Render Pipeline/Particles/Unlit"));
        m.SetColor("_BaseColor", color);
        m.SetFloat("_Surface", 1f);
        m.SetFloat("_Blend", 2f);
        m.SetFloat("_SrcBlend", (float)UnityEngine.Rendering.BlendMode.SrcAlpha);
        m.SetFloat("_DstBlend", (float)UnityEngine.Rendering.BlendMode.One);
        if (m.HasProperty("_SrcBlendAlpha")) m.SetFloat("_SrcBlendAlpha", (float)UnityEngine.Rendering.BlendMode.One);
        if (m.HasProperty("_DstBlendAlpha")) m.SetFloat("_DstBlendAlpha", (float)UnityEngine.Rendering.BlendMode.One);
        m.SetFloat("_ZWrite", 0f);
        m.SetFloat("_Cull", 0f);
        m.SetOverrideTag("RenderType", "Transparent");
        m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
        m.renderQueue = (int)RenderQueue.Transparent;
        return SaveMaterial(m, name);
    }

    private static Material SaveMaterial(Material m, string name)
    {
        m.name = name;
        AssetDatabase.CreateAsset(m, $"{GenRoot}/Materials/{name}.mat");
        return m;
    }

    private static Shader FindShader(string name)
    {
        Shader shader = Shader.Find(name);
        if (shader == null)
        {
            Debug.LogError("Neon Courier: shader not found: " + name + ". Falling back to URP Lit.");
            shader = Shader.Find("Universal Render Pipeline/Lit");
        }
        return shader;
    }

    private static Texture2D NewTexture(int width, int height, bool linear)
    {
        Texture2D texture = new Texture2D(width, height, TextureFormat.RGBA32, true, linear);
        texture.wrapMode = TextureWrapMode.Repeat;
        texture.filterMode = FilterMode.Trilinear;
        texture.anisoLevel = 8;
        return texture;
    }

    private static Texture2D SaveTexture(Texture2D texture, Color[] pixels, string name)
    {
        texture.SetPixels(pixels);
        texture.Apply(true);
        texture.name = name;
        AssetDatabase.CreateAsset(texture, $"{GenRoot}/Textures/{name}.asset");
        return texture;
    }

    // 8x8 windows per tile: dark facade, glass, and a random mix of warm, cool, pink and cyan lit windows.
    private static void MakeWindowTextures(out Texture2D albedo, out Texture2D emission)
    {
        const int size = 256, cell = 32;
        Color[] a = new Color[size * size];
        Color[] e = new Color[size * size];
        Color wall = new Color(0.05f, 0.055f, 0.075f);
        Color glass = new Color(0.1f, 0.11f, 0.15f);
        for (int cy = 0; cy < 8; cy++)
        {
            for (int cx = 0; cx < 8; cx++)
            {
                bool lit = Hash(cx, cy, 7) < 0.42f;
                float pick = Hash(cx, cy, 11);
                Color litColor = pick < 0.55f ? new Color(1f, 0.72f, 0.42f)
                    : pick < 0.8f ? new Color(0.6f, 0.82f, 1f)
                    : pick < 0.92f ? new Color(1f, 0.4f, 0.85f)
                    : new Color(0.35f, 1f, 1f);
                litColor *= 0.45f + 0.55f * Hash(cx, cy, 13);
                bool blinds = Hash(cx, cy, 17) < 0.3f;
                for (int py = 0; py < cell; py++)
                {
                    for (int px = 0; px < cell; px++)
                    {
                        int x = cx * cell + px, y = cy * cell + py;
                        int i = y * size + x;
                        bool window = px >= 5 && px < 27 && py >= 6 && py < 26 && px != 16;
                        Color baseColor = wall * (0.88f + 0.24f * Hash(x, y, 3));
                        if (px == 0 || py == 0) baseColor *= 0.6f;
                        Color glow = Color.black;
                        if (window)
                        {
                            baseColor = glass;
                            if (lit) glow = litColor * (blinds && py % 3 == 0 ? 0.3f : 1f);
                        }
                        baseColor.a = 1f;
                        glow.a = 1f;
                        a[i] = baseColor;
                        e[i] = glow;
                    }
                }
            }
        }
        albedo = SaveTexture(NewTexture(size, size, false), a, "Windows Albedo");
        emission = SaveTexture(NewTexture(size, size, false), e, "Windows Emission");
    }

    // Wet asphalt: dark noisy base, and a smoothness map (alpha) with glossy puddles.
    private static void MakeAsphaltTextures(out Texture2D albedo, out Texture2D gloss)
    {
        const int size = 256;
        Color[] a = new Color[size * size];
        Color[] g = new Color[size * size];
        for (int y = 0; y < size; y++)
        {
            for (int x = 0; x < size; x++)
            {
                float u = x / (float)size, v = y / (float)size;
                float n = Fbm(u, v, 8, 101, 4);
                float puddle = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0.5f, 0.62f, Fbm(u, v, 4, 202, 3)));
                float speck = Hash(x, y, 5) > 0.97f ? 0.05f : 0f;
                float grey = (0.055f + n * 0.045f + speck) * Mathf.Lerp(1f, 0.55f, puddle);
                a[y * size + x] = new Color(grey, grey, grey * 1.08f, 1f);
                float smooth = Mathf.Lerp(Mathf.Lerp(0.45f, 0.7f, n), 0.97f, puddle);
                g[y * size + x] = new Color(0f, 0f, 0f, smooth);
            }
        }
        albedo = SaveTexture(NewTexture(size, size, false), a, "Asphalt Albedo");
        gloss = SaveTexture(NewTexture(size, size, true), g, "Asphalt Gloss");
    }

    private static Texture2D MakePavementTexture()
    {
        const int size = 256, slab = 64;
        Color[] p = new Color[size * size];
        for (int y = 0; y < size; y++)
        {
            for (int x = 0; x < size; x++)
            {
                int sx = x / slab, sy = y / slab;
                bool grout = x % slab < 2 || y % slab < 2;
                float tone = 0.1f + 0.05f * Hash(sx, sy, 21) + 0.02f * Hash(x, y, 23);
                if (grout) tone *= 0.45f;
                p[y * size + x] = new Color(tone, tone, tone * 1.12f, 1f);
            }
        }
        return SaveTexture(NewTexture(size, size, false), p, "Pavement");
    }

    private static void MakePlazaTextures(out Texture2D albedo, out Texture2D emission)
    {
        const int size = 256, tile = 32;
        Color[] a = new Color[size * size];
        Color[] e = new Color[size * size];
        for (int y = 0; y < size; y++)
        {
            for (int x = 0; x < size; x++)
            {
                bool line = x % tile < 2 || y % tile < 2;
                float tone = 0.04f + 0.02f * Hash(x / tile, y / tile, 31);
                a[y * size + x] = line ? new Color(0.2f, 0.3f, 0.35f, 1f) : new Color(tone, tone, tone * 1.2f, 1f);
                e[y * size + x] = line ? new Color(0.6f, 0.9f, 1f, 1f) : Color.black;
            }
        }
        albedo = SaveTexture(NewTexture(size, size, false), a, "Plaza Albedo");
        emission = SaveTexture(NewTexture(size, size, false), e, "Plaza Emission");
    }

    // Vertical sign: a frame and five made-up glyphs drawn from random strokes on a 4x4 grid.
    private static Texture2D MakeGlyphTexture(int variant)
    {
        const int w = 64, h = 256;
        Color[] p = new Color[w * h];
        Fill(p, w, 0, 0, w, h, Color.black);
        Frame(p, w, h, 3, Color.white);
        for (int glyph = 0; glyph < 5; glyph++)
        {
            int y0 = 10 + glyph * 49;
            DrawGlyph(p, w, 12, y0, 40, 40, 4);
        }
        return SaveTexture(NewTexture(w, h, false), p, "Sign Glyphs " + variant);
    }

    private static void DrawGlyph(Color[] p, int w, int x0, int y0, int gw, int gh, int stroke)
    {
        int strokes = 3 + _rng.Next(4);
        for (int s = 0; s < strokes; s++)
        {
            if (_rng.Next(2) == 0)
            {
                int row = _rng.Next(4), c0 = _rng.Next(3), c1 = c0 + 1 + _rng.Next(3 - c0);
                int y = y0 + row * (gh - stroke) / 3;
                Fill(p, w, x0 + c0 * (gw - stroke) / 3, y, x0 + c1 * (gw - stroke) / 3 + stroke, y + stroke, Color.white);
            }
            else
            {
                int col = _rng.Next(4), r0 = _rng.Next(3), r1 = r0 + 1 + _rng.Next(3 - r0);
                int x = x0 + col * (gw - stroke) / 3;
                Fill(p, w, x, y0 + r0 * (gh - stroke) / 3, x + stroke, y0 + r1 * (gh - stroke) / 3 + stroke, Color.white);
            }
        }
    }

    // Holographic ad: rings and bars, diagonal stripes, or a waveform; with scanlines and a frame.
    private static Texture2D MakeAdTexture(int variant)
    {
        const int size = 256;
        Color[] p = new Color[size * size];
        for (int y = 0; y < size; y++)
        {
            for (int x = 0; x < size; x++)
            {
                float v = 0f;
                if (variant == 0)
                {
                    float d = Vector2.Distance(new Vector2(x, y), new Vector2(128f, 150f));
                    if (d < 90f && d % 22f < 6f) v = 1f;
                    if (y > 22 && y < 60 && x % 40 > 6 && x % 40 < 34 && Hash(x / 40, 0, 41) > 0.2f) v = 0.8f;
                }
                else if (variant == 1)
                {
                    if ((x + y) % 40 < 14 && y > 70 && y < 200) v = 1f;
                    if (y > 24 && y < 56 && x > 24 && x < 232) v = (x / 16) % 2 == 0 ? 0.9f : 0.2f;
                }
                else
                {
                    float wave = 128f + Mathf.Sin(x * 0.08f) * 40f + Mathf.Sin(x * 0.23f) * 15f;
                    if (Mathf.Abs(y - wave) < 3f) v = 1f;
                    else if (x % 32 == 0 || y % 32 == 0) v = 0.22f;
                }
                if (y % 4 == 0) v *= 0.5f;
                p[y * size + x] = new Color(v, v, v, 1f);
            }
        }
        Frame(p, size, size, 5, Color.white);
        if (variant != 2)
        {
            for (int g = 0; g < 5; g++)
            {
                DrawGlyph(p, size, 20 + g * 44, 212, 32, 32, 3);
            }
        }
        return SaveTexture(NewTexture(size, size, false), p, "Holo Ad " + variant);
    }

    private static void Fill(Color[] p, int w, int x0, int y0, int x1, int y1, Color c)
    {
        int h = p.Length / w;
        for (int y = Mathf.Max(0, y0); y < Mathf.Min(h, y1); y++)
        {
            for (int x = Mathf.Max(0, x0); x < Mathf.Min(w, x1); x++)
            {
                p[y * w + x] = c;
            }
        }
    }

    private static void Frame(Color[] p, int w, int h, int t, Color c)
    {
        Fill(p, w, 0, 0, w, t, c);
        Fill(p, w, 0, h - t, w, h, c);
        Fill(p, w, 0, 0, t, h, c);
        Fill(p, w, w - t, 0, w, h, c);
    }

    private static float Hash(int x, int y, int seed)
    {
        unchecked
        {
            uint h = (uint)x * 374761393u + (uint)y * 668265263u + (uint)seed * 2246822519u;
            h = (h ^ (h >> 13)) * 1274126177u;
            h ^= h >> 16;
            return (h & 0xFFFFFF) / 16777215f;
        }
    }

    private static float ValueNoise(float x, float y, int period, int seed)
    {
        int x0 = Mathf.FloorToInt(x), y0 = Mathf.FloorToInt(y);
        float fx = x - x0, fy = y - y0;
        fx = fx * fx * (3f - 2f * fx);
        fy = fy * fy * (3f - 2f * fy);
        int xa = Mod(x0, period), xb = Mod(x0 + 1, period), ya = Mod(y0, period), yb = Mod(y0 + 1, period);
        float top = Mathf.Lerp(Hash(xa, ya, seed), Hash(xb, ya, seed), fx);
        float bottom = Mathf.Lerp(Hash(xa, yb, seed), Hash(xb, yb, seed), fx);
        return Mathf.Lerp(top, bottom, fy);
    }

    // Tileable fractal noise over u, v in 0..1.
    private static float Fbm(float u, float v, int basePeriod, int seed, int octaves)
    {
        float sum = 0f, amplitude = 0.5f, norm = 0f;
        int period = basePeriod;
        for (int o = 0; o < octaves; o++)
        {
            sum += amplitude * ValueNoise(u * period, v * period, period, seed + o * 31);
            norm += amplitude;
            amplitude *= 0.5f;
            period *= 2;
        }
        return sum / norm;
    }

    private static int Mod(int a, int m)
    {
        int r = a % m;
        return r < 0 ? r + m : r;
    }

    // ------------------------------------------------------------------ Small helpers

    private static float Range(float min, float max) => min + (float)_rng.NextDouble() * (max - min);

    private static bool Chance(float probability) => _rng.NextDouble() < probability;

    private static Vector3 Abs(Vector3 v) => new Vector3(Mathf.Abs(v.x), Mathf.Abs(v.y), Mathf.Abs(v.z));

    private static void Progress(string step, float t)
    {
        EditorUtility.DisplayProgressBar("Building Neon City", step, t);
    }

    private static void EnsureFolder(string parent, string name)
    {
        if (!AssetDatabase.IsValidFolder(parent + "/" + name))
        {
            AssetDatabase.CreateFolder(parent, name);
        }
    }

    private static T LoadOrCreate<T>(string path) where T : ScriptableObject
    {
        T asset = AssetDatabase.LoadAssetAtPath<T>(path);
        if (asset == null)
        {
            asset = ScriptableObject.CreateInstance<T>();
            AssetDatabase.CreateAsset(asset, path);
        }
        return asset;
    }

    private static void MarkStatic(GameObject go)
    {
        GameObjectUtility.SetStaticEditorFlags(go, StaticEditorFlags.BatchingStatic | StaticEditorFlags.ReflectionProbeStatic
            | StaticEditorFlags.OccluderStatic | StaticEditorFlags.OccludeeStatic);
    }

    private static GameObject Cube(string name, Vector3 position, Quaternion rotation, Vector3 scale, Material material, Transform parent, bool collider, bool isStatic = true)
    {
        GameObject go = GameObject.CreatePrimitive(PrimitiveType.Cube);
        go.name = name;
        go.transform.SetParent(parent, false);
        go.transform.SetPositionAndRotation(position, rotation);
        go.transform.localScale = scale;
        go.GetComponent<Renderer>().sharedMaterial = material;
        if (!collider) Object.DestroyImmediate(go.GetComponent<Collider>());
        if (isStatic) MarkStatic(go);
        return go;
    }

    private static void Box(string name, Vector3 min, Vector3 max, Material material, Transform parent, bool collider)
    {
        Cube(name, (min + max) * 0.5f, Quaternion.identity, max - min, material, parent, collider);
    }

    private static GameObject Part(PrimitiveType type, string name, Transform parent, Vector3 localPosition, Vector3 localEuler, Vector3 localScale, Material material)
    {
        GameObject go = GameObject.CreatePrimitive(type);
        go.name = name;
        go.transform.SetParent(parent, false);
        go.transform.localPosition = localPosition;
        go.transform.localRotation = Quaternion.Euler(localEuler);
        go.transform.localScale = localScale;
        go.GetComponent<Renderer>().sharedMaterial = material;
        Object.DestroyImmediate(go.GetComponent<Collider>());
        return go;
    }

    private static void AddCollider(Vector3 center, Vector3 size)
    {
        GameObject go = new GameObject("Building Collider");
        go.transform.SetParent(_collidersRoot, false);
        go.transform.position = center;
        go.AddComponent<BoxCollider>().size = size;
    }

    private static Light PointLight(string name, Vector3 position, Color color, float intensity, float range, Transform parent)
    {
        GameObject go = new GameObject(name);
        go.transform.SetParent(parent, false);
        go.transform.position = position;
        Light light = go.AddComponent<Light>();
        light.type = UnityEngine.LightType.Point;
        light.color = color;
        light.intensity = intensity;
        light.range = range;
        light.shadows = LightShadows.None;
        return light;
    }

    private static Light AddLight(Transform parent, string name, UnityEngine.LightType type, Vector3 localPosition, Vector3 localEuler, Color color, float intensity, float range)
    {
        GameObject go = new GameObject(name);
        go.transform.SetParent(parent, false);
        go.transform.localPosition = localPosition;
        go.transform.localRotation = Quaternion.Euler(localEuler);
        Light light = go.AddComponent<Light>();
        light.type = type;
        light.color = color;
        light.intensity = intensity;
        light.range = range;
        light.shadows = LightShadows.None;
        return light;
    }

    private static GameObject MeshObject(string name, MeshBuilder builder, Material[] materials, Transform parent, bool castShadows)
    {
        if (builder.IsEmpty) return null;
        Mesh mesh = builder.Build(name);
        if (_meshContainer == null)
        {
            AssetDatabase.CreateAsset(mesh, GenRoot + "/Meshes/CityMeshes.asset");
            _meshContainer = mesh;
        }
        else
        {
            AssetDatabase.AddObjectToAsset(mesh, _meshContainer);
        }
        GameObject go = new GameObject(name);
        go.transform.SetParent(parent, false);
        go.AddComponent<MeshFilter>().sharedMesh = mesh;
        MeshRenderer renderer = go.AddComponent<MeshRenderer>();
        renderer.sharedMaterials = materials;
        renderer.shadowCastingMode = castShadows ? ShadowCastingMode.On : ShadowCastingMode.Off;
        MarkStatic(go);
        return go;
    }

    /// <summary>Collects quads and boxes into one mesh with several sub-meshes (one per material).</summary>
    private class MeshBuilder
    {
        private readonly List<Vector3> _vertices = new List<Vector3>();
        private readonly List<Vector3> _normals = new List<Vector3>();
        private readonly List<Vector2> _uvs = new List<Vector2>();
        private readonly List<int>[] _triangles;

        public MeshBuilder(int submeshes)
        {
            _triangles = new List<int>[submeshes];
            for (int i = 0; i < submeshes; i++) _triangles[i] = new List<int>();
        }

        public bool IsEmpty => _vertices.Count == 0;

        // Adds a quad and orders its triangles so the side facing 'normal' is the visible one.
        public void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector3 normal, Vector2 ua, Vector2 ub, Vector2 uc, Vector2 ud, int sub)
        {
            int i = _vertices.Count;
            _vertices.Add(a); _vertices.Add(b); _vertices.Add(c); _vertices.Add(d);
            for (int k = 0; k < 4; k++) _normals.Add(normal);
            _uvs.Add(ua); _uvs.Add(ub); _uvs.Add(uc); _uvs.Add(ud);
            List<int> t = _triangles[sub];
            if (Vector3.Dot(Vector3.Cross(b - a, c - a), normal) >= 0f)
            {
                t.Add(i); t.Add(i + 1); t.Add(i + 2);
                t.Add(i); t.Add(i + 2); t.Add(i + 3);
            }
            else
            {
                t.Add(i); t.Add(i + 2); t.Add(i + 1);
                t.Add(i); t.Add(i + 3); t.Add(i + 2);
            }
        }

        public void FlatQuad(float x0, float z0, float x1, float z1, float y, float uvScale, int sub)
        {
            Quad(new Vector3(x0, y, z0), new Vector3(x0, y, z1), new Vector3(x1, y, z1), new Vector3(x1, y, z0), Vector3.up,
                new Vector2(x0, z0) * uvScale, new Vector2(x0, z1) * uvScale, new Vector2(x1, z1) * uvScale, new Vector2(x1, z0) * uvScale, sub);
        }

        // Axis-aligned box with world-scaled UVs on its sides (so window grids line up) and a top; no bottom.
        public void Box(Vector3 min, Vector3 max, int sideSub, int topSub, Vector2 uvScale, Vector2 uvOffset, float topUvScale)
        {
            float x0 = min.x, y0 = min.y, z0 = min.z, x1 = max.x, y1 = max.y, z1 = max.z;
            Side(new Vector3(x0, y0, z0), new Vector3(x1, y0, z0), new Vector3(x1, y1, z0), new Vector3(x0, y1, z0), Vector3.back, x0, x1, y0, y1, sideSub, uvScale, uvOffset);
            Side(new Vector3(x1, y0, z1), new Vector3(x0, y0, z1), new Vector3(x0, y1, z1), new Vector3(x1, y1, z1), Vector3.forward, -x1, -x0, y0, y1, sideSub, uvScale, uvOffset);
            Side(new Vector3(x0, y0, z1), new Vector3(x0, y0, z0), new Vector3(x0, y1, z0), new Vector3(x0, y1, z1), Vector3.left, -z1, -z0, y0, y1, sideSub, uvScale, uvOffset);
            Side(new Vector3(x1, y0, z0), new Vector3(x1, y0, z1), new Vector3(x1, y1, z1), new Vector3(x1, y1, z0), Vector3.right, z0, z1, y0, y1, sideSub, uvScale, uvOffset);
            Quad(new Vector3(x0, y1, z0), new Vector3(x1, y1, z0), new Vector3(x1, y1, z1), new Vector3(x0, y1, z1), Vector3.up,
                new Vector2(x0, z0) * topUvScale, new Vector2(x1, z0) * topUvScale, new Vector2(x1, z1) * topUvScale, new Vector2(x0, z1) * topUvScale, topSub);
        }

        // Emissive strip: any two opposite corners, one material slot for every face.
        public void Strip(Vector3 cornerA, Vector3 cornerB, int sub)
        {
            Box(Vector3.Min(cornerA, cornerB), Vector3.Max(cornerA, cornerB), sub, sub, Vector2.one, Vector2.zero, 1f);
        }

        private void Side(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector3 normal, float u0, float u1, float y0, float y1, int sub, Vector2 scale, Vector2 offset)
        {
            Vector2 ua = new Vector2(u0 * scale.x + offset.x, y0 * scale.y + offset.y);
            Vector2 ub = new Vector2(u1 * scale.x + offset.x, y0 * scale.y + offset.y);
            Vector2 uc = new Vector2(u1 * scale.x + offset.x, y1 * scale.y + offset.y);
            Vector2 ud = new Vector2(u0 * scale.x + offset.x, y1 * scale.y + offset.y);
            Quad(a, b, c, d, normal, ua, ub, uc, ud, sub);
        }

        public Mesh Build(string name)
        {
            Mesh mesh = new Mesh();
            mesh.name = name;
            if (_vertices.Count > 65000) mesh.indexFormat = IndexFormat.UInt32;
            mesh.SetVertices(_vertices);
            mesh.SetNormals(_normals);
            mesh.SetUVs(0, _uvs);
            mesh.subMeshCount = _triangles.Length;
            for (int i = 0; i < _triangles.Length; i++)
            {
                mesh.SetTriangles(_triangles[i], i);
            }
            mesh.RecalculateBounds();
            return mesh;
        }
    }
}
