# Lesson 8

## Vocabulary

| Word | Meaning |
| --- | --- |
| iteration | One pass through a loop |
| loop | Code that repeats |
| for loop | A loop that processes a sequence or fixed range |
| range | A Python sequence of integers |
| loop variable | The value that changes each iteration |
| while loop | A loop that repeats while a condition is true |
| stopping condition | The condition that ends repetition |
| infinite loop | A loop that never reaches its stopping condition |

## Examples

### 1. Use a for loop

```python
for rep in range(1, 6):
    print("Rep", rep, ": stretch")
```

Predict the first and last values. Then compare `range(5)`, `range(1, 6)`, and `range(2, 11, 2)`.

### 2. Use a while loop

```python
battery = 70

while battery < 100:
    print("Charging:", battery)
    battery = battery + 10

print("Full")
```

Trace the values `70`, `80`, and `90`. The update is necessary because it lets the loop reach its stopping condition.

## Individual practice

Choose one type of loop and print the numbers 1 through 50.

Challenge: use `x` characters to print a slide shape.
