using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// Editor menu that builds the Story 001 test street: tuning asset, placeholder materials, a flat street with a long straight,
/// a sharp 90 degree corner, a shorter straight, walls and an end wall, the car, chase camera and a dim light.
/// Placeholders only; the neon look is Story 005.
/// </summary>
public static class NeonCourierSetupMenu
{
    private const string DataFolder = "Assets/Data";
    private const string MaterialFolder = "Assets/Materials/TestStreet";
    private const string ScenePath = "Assets/Scenes/TestStreet.unity";
    private const float RoadWidth = 14f;

    /// <summary>Creates Assets/Data/CarTuning.asset (if missing), the materials and Assets/Scenes/TestStreet.unity.</summary>
    [MenuItem("Neon Courier/Build Story 001 Test Street")]
    public static void BuildTestStreet()
    {
        if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
        {
            return;
        }

        EnsureFolder("Assets", "Data");
        EnsureFolder("Assets", "Materials");
        EnsureFolder("Assets/Materials", "TestStreet");
        EnsureFolder("Assets", "Scenes");

        string tuningPath = DataFolder + "/CarTuning.asset";
        CarTuning tuning = AssetDatabase.LoadAssetAtPath<CarTuning>(tuningPath);
        if (tuning == null)
        {
            tuning = ScriptableObject.CreateInstance<CarTuning>();
            AssetDatabase.CreateAsset(tuning, tuningPath);
        }

        Material ground = LoadOrCreateMaterial("Ground", new Color(0.08f, 0.09f, 0.12f));
        Material road = LoadOrCreateMaterial("Road", new Color(0.28f, 0.28f, 0.32f));
        Material stripe = LoadOrCreateMaterial("Stripe", new Color(0.9f, 0.9f, 0.9f));
        Material wall = LoadOrCreateMaterial("Wall", new Color(0.75f, 0.2f, 0.25f));
        Material carBody = LoadOrCreateMaterial("CarBody", new Color(0.1f, 0.6f, 0.9f));
        Material carCabin = LoadOrCreateMaterial("CarCabin", new Color(0.05f, 0.1f, 0.2f));
        Material carTail = LoadOrCreateMaterial("CarTail", new Color(1f, 0.1f, 0.1f));
        AssetDatabase.SaveAssets();

        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

        GameObject street = new GameObject("TestStreet");
        Transform parent = street.transform;

        // One big ground slab with the only floor collider (no seams). Top surface is at y = 0.
        CreateBlock("Ground", new Vector3(50f, -0.5f, 107.5f), new Vector3(160f, 1f, 275f), ground, true, parent);

        // Visual-only road: straight 1 (z 0..200, along +Z), then corner and straight 2 (x -7..107, z 200..214, along +X).
        CreateBlock("RoadStraight1", new Vector3(0f, 0.02f, 100f), new Vector3(RoadWidth, 0.04f, 200f), road, false, parent);
        CreateBlock("RoadCornerAndStraight2", new Vector3(50f, 0.02f, 207f), new Vector3(114f, 0.04f, RoadWidth), road, false, parent);
        for (float z = 10f; z <= 190f; z += 10f)
        {
            CreateBlock("Dash", new Vector3(0f, 0.05f, z), new Vector3(0.3f, 0.04f, 3f), stripe, false, parent);
        }
        for (float x = 20f; x <= 100f; x += 10f)
        {
            CreateBlock("Dash", new Vector3(x, 0.05f, 207f), new Vector3(3f, 0.04f, 0.3f), stripe, false, parent);
        }

        // Walls (1 m thick, 3 m tall, overlapping at the joints).
        CreateBlock("WallLeft", new Vector3(-7.5f, 1.5f, 107f), new Vector3(1f, 3f, 215f), wall, true, parent);
        CreateBlock("WallRightStraight1", new Vector3(7.5f, 1.5f, 100f), new Vector3(1f, 3f, 200f), wall, true, parent);
        CreateBlock("WallInnerCorner", new Vector3(57f, 1.5f, 199.5f), new Vector3(100f, 3f, 1f), wall, true, parent);
        CreateBlock("WallOuterTop", new Vector3(50f, 1.5f, 214.5f), new Vector3(115f, 3f, 1f), wall, true, parent);
        CreateBlock("WallFarEnd", new Vector3(107.5f, 1.5f, 207f), new Vector3(1f, 3f, 15f), wall, true, parent);
        CreateBlock("WallStart", new Vector3(0f, 1.5f, -0.5f), new Vector3(16f, 3f, 1f), wall, true, parent);

        // Car: a 2 x 0.8 x 4 m cube body (its BoxCollider is the car collider) facing +Z.
        GameObject car = GameObject.CreatePrimitive(PrimitiveType.Cube);
        car.name = "Car";
        car.transform.position = new Vector3(0f, 0.5f, 10f);
        car.transform.localScale = new Vector3(2f, 0.8f, 4f);
        car.GetComponent<Renderer>().sharedMaterial = carBody;
        CarController controller = car.AddComponent<CarController>(); // also adds the Rigidbody
        controller.Tuning = tuning;
        car.AddComponent<KeyboardCarInput>();
        AddCarPart(car.transform, "Cabin", new Vector3(0f, 0.85f, -0.1f), new Vector3(0.8f, 0.7f, 0.5f), carCabin);
        AddCarPart(car.transform, "TailBar", new Vector3(0f, 0.1f, -0.5f), new Vector3(0.9f, 0.25f, 0.04f), carTail);

        // Camera.
        GameObject cameraObject = new GameObject("Main Camera");
        cameraObject.tag = "MainCamera";
        Camera camera = cameraObject.AddComponent<Camera>();
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = new Color(0.02f, 0.02f, 0.05f);
        cameraObject.AddComponent<AudioListener>();
        cameraObject.transform.position = new Vector3(0f, 3f, 3f);
        ChaseCamera chase = cameraObject.AddComponent<ChaseCamera>();
        chase.Target = car.transform;
        chase.Tuning = tuning;

        // One dim directional light plus flat ambient so shaded sides stay readable.
        GameObject lightObject = new GameObject("Directional Light");
        Light light = lightObject.AddComponent<Light>();
        light.type = LightType.Directional;
        light.intensity = 0.6f;
        light.color = new Color(0.8f, 0.85f, 1f);
        lightObject.transform.rotation = Quaternion.Euler(50f, -30f, 0f);
        RenderSettings.ambientMode = AmbientMode.Flat;
        RenderSettings.ambientLight = new Color(0.25f, 0.25f, 0.3f);

        EditorSceneManager.SaveScene(EditorSceneManager.GetActiveScene(), ScenePath);
        AssetDatabase.SaveAssets();
        Debug.Log("Built TestStreet. Press Play.");
    }

    private static void EnsureFolder(string parentFolder, string name)
    {
        if (!AssetDatabase.IsValidFolder(parentFolder + "/" + name))
        {
            AssetDatabase.CreateFolder(parentFolder, name);
        }
    }

    private static Material LoadOrCreateMaterial(string name, Color color)
    {
        string path = MaterialFolder + "/" + name + ".mat";
        Material material = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (material == null)
        {
            material = new Material(Shader.Find("Universal Render Pipeline/Lit"));
            AssetDatabase.CreateAsset(material, path);
        }
        material.SetColor("_BaseColor", color);
        EditorUtility.SetDirty(material);
        return material;
    }

    private static GameObject CreateBlock(string name, Vector3 center, Vector3 size, Material material, bool keepCollider, Transform parent)
    {
        GameObject block = GameObject.CreatePrimitive(PrimitiveType.Cube);
        block.name = name;
        block.transform.SetParent(parent, false);
        block.transform.position = center;
        block.transform.localScale = size;
        block.GetComponent<Renderer>().sharedMaterial = material;
        if (!keepCollider)
        {
            Object.DestroyImmediate(block.GetComponent<Collider>());
        }
        return block;
    }

    private static void AddCarPart(Transform car, string name, Vector3 localPosition, Vector3 localScale, Material material)
    {
        GameObject part = GameObject.CreatePrimitive(PrimitiveType.Cube);
        part.name = name;
        part.transform.SetParent(car, false);
        part.transform.localPosition = localPosition;
        part.transform.localScale = localScale;
        part.GetComponent<Renderer>().sharedMaterial = material;
        Object.DestroyImmediate(part.GetComponent<Collider>());
    }
}
