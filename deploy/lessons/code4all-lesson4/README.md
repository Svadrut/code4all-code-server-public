# Lesson 4

## Vocabulary

| Word | Meaning |
| --- | --- |
| integer | A whole number |
| float | A number with a decimal part |
| boolean | Either `True` or `False` |
| string | A sequence of characters stored together |
| type conversion | Changing a value from one type to another |
| TypeError | An error caused by using a value of the wrong type |

## Examples

### 1. Use different data types

```python
player = "Maya"
score = 10
accuracy = 0.8
has_key = False

score = score + 5
has_key = True
```

### 2. Convert a number to text

This line causes a `TypeError` because a string and an integer cannot be joined with `+`:

```python
print("Score: " + score)
```

Convert the number or print it after a comma:

```python
print("Score: " + str(score))
print("Score:", score)
```

### 3. Convert text to a number

```python
age_text = "14"
age_number = int(age_text)
print(age_number + 1)
```

## Individual practice

Build a pet-status program with variables for name, age, hunger level, weight, and whether the pet is asleep. Print the initial status, update at least two values after feeding or playing, and print the new status. At least one printed line must combine text and a number correctly.
