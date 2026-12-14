# How the final AI runs in the web portal

The two models in this folder (version 2026-12-06) run inside the Supabase edge function
`supabase/functions/iot-reading/index.ts`, the same way the earlier models did. No Python server is needed.

## The flow

1. The area manager presses **Take reading**. The device is read for 60 seconds and the readings are averaged.
2. The edge function runs `analyze_milk` on the average (the TypeScript copy between the `milk-ai` markers), with:
   - the milk type of the farmer (cow, buffalo or mixed)
   - storage temperature 4 °C (`platform_settings.storage_temp_c`)
   - the device's probe calibration (`iot_devices.ph_offset`, `iot_devices.ec25_gain`)
3. The answer is saved on the reading (`device_readings`: `final_decision`, `final_reason`, the model 1 and model 2 columns, and the full answer in `ai`).
4. The database (`supabase/49_final_ai.sql`) turns the decision into the grade and the price:

   | Decision | What happens |
   |---|---|
   | ACCEPT | bought as Premium |
   | ACCEPT_PROCESS_SOON | bought as Fresh (quality Good) or Standard |
   | HOLD | not bought: test again or return it |
   | RETEST | take a new reading |
   | REJECT | not bought |

## Sample readings

Every device reads the real IoT device (Firebase). Only if an admin switches a device to **Sample readings** (admin, IoT devices, Manage), a test does not read Firebase.
Each new milk gets a random reading: mostly fresh, sometimes old, watered, near the sour limit, sour or mastitis.
Testing the same farmer's milk again within 30 minutes gives the same milk with new sensor noise.

## Updating the models

1. `pip install -r requirements.txt`
2. `python export_for_supabase.py` writes `public/models/apnadairy-ai-<version>.bin` and prints its sha256
   (it also checks the exported trees give exactly the same numbers as CatBoost).
3. Put the new file name and sha256 in `MILK_AI_FILE` / `MILK_AI_SHA256` in the edge function.
4. `python make_parity_reference.py 20000` then `node --experimental-strip-types test_parity.mjs`.
   Result on 2026-12-10: 20,016 readings, 0 differences (decisions, numbers, reasons and warnings).
5. Push (the website serves the file), then redeploy the `iot-reading` function.
