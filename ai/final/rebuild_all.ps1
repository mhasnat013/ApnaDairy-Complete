# Rebuild both models from scratch (Windows PowerShell, venv active). ~30 min on a laptop.
python generate_dataset_shelf_life.py
python generate_dataset_shelf_life.py --batches 2000 --farms 400 --seed 9101 --out data/shelf_life_holdout.csv
python train_shelf_life.py
python generate_dataset_water.py
python generate_dataset_water.py --batches 2000 --farms 400 --seed 9201 --out data/water_holdout.csv
python train_water.py
python run_tests.py
python test_shelf_life.py
python test_water.py
